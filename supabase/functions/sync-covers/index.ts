// sync-covers: background job, run every minute by pg_cron (job "sync-covers").
// Finds records whose cover is still hosted on an outside image host (mostly
// i.discogs.com) and copies a batch of them into the album-covers bucket.
// Covers every path: old covers, CSV imports, app saves whose copy failed.
//
// Auth: verify_jwt is off; the request must carry header x-sync-secret equal
// to the Vault secret "cover_sync_secret" (checked via the
// cover_sync_secret_matches RPC, so this function never reads the secret).
//
// Covers that fail 3 times for the same source URL are skipped (table
// cover_sync_failures); 404/unsupported images count as 3 at once.
//
// Optional body { "user_id": "<uuid>" } limits a run to one user (for testing).
import { adminClient, allowedSource, CoverError, storeCover } from '../_shared/covers.ts';

const BATCH = 20;
const CONCURRENCY = 4;
const MAX_TRIES = 3;

const admin = adminClient();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  const candidate = req.headers.get('x-sync-secret') ?? '';
  const { data: ok } = candidate
    ? await admin.rpc('cover_sync_secret_matches', { candidate })
    : { data: false };
  if (!ok) return json({ error: 'Forbidden' }, 403);

  let onlyUser: string | undefined;
  try {
    const body = await req.json();
    if (typeof body?.user_id === 'string') onlyUser = body.user_id;
  } catch { /* no body */ }

  const { data: failures } = await admin.from('cover_sync_failures').select('record_id, source_url, tries');
  const failed = new Map((failures ?? []).map((f) => [f.record_id as string, f]));

  // Outside-hosted covers. Fetch extra so skipped failures don't starve the batch.
  let query = admin
    .from('records')
    .select('id, user_id, album_art_url')
    .like('album_art_url', 'https://%')
    .not('album_art_url', 'like', '%/storage/v1/object/public/album-covers/%');
  if (onlyUser) query = query.eq('user_id', onlyUser);
  const { data: rows, error } = await query.order('created_at').limit(BATCH + failed.size);
  if (error) return json({ error: error.message }, 500);

  const todo = (rows ?? [])
    .filter((r) => {
      const f = failed.get(r.id);
      return !(f && f.source_url === r.album_art_url && f.tries >= MAX_TRIES);
    })
    .slice(0, BATCH);

  let copied = 0;
  const errors: string[] = [];

  async function work(r: { id: string; user_id: string; album_art_url: string }) {
    const source = allowedSource(r.album_art_url);
    try {
      if (!source) throw new CoverError('Unsupported image host', 422, true);
      const url = await storeCover(admin, r.user_id, r.id, source);
      // Only replace if the record still points at the same source (user may have changed it).
      const { data: updated } = await admin
        .from('records')
        .update({ album_art_url: url })
        .eq('id', r.id)
        .eq('album_art_url', r.album_art_url)
        .select('id');
      if (updated?.length) copied++;
      await admin.from('cover_sync_failures').delete().eq('record_id', r.id);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      errors.push(`${r.id}: ${message}`);
      const prev = failed.get(r.id);
      const base = prev && prev.source_url === r.album_art_url ? prev.tries : 0;
      const tries = e instanceof CoverError && e.permanent ? MAX_TRIES : base + 1;
      await admin.from('cover_sync_failures').upsert({
        record_id: r.id,
        source_url: r.album_art_url,
        tries,
        last_error: message.slice(0, 500),
        updated_at: new Date().toISOString(),
      });
    }
  }

  const queue = [...todo];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let r = queue.shift(); r; r = queue.shift()) await work(r);
  }));

  return json({ checked: todo.length, copied, failed: errors.length, errors: errors.slice(0, 5) });
});
