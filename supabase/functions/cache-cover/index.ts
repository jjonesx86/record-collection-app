// cache-cover: copy one record's cover into our own Storage right away
// (called by the app when an album is added or its art is refreshed).
// Older covers are copied automatically by the sync-covers background job.
//
// Why server-side: Discogs' image host (i.discogs.com) sends no CORS headers,
// so the browser can display covers but can't read their bytes to upload them.
//
// POST { record_id: string, source_url?: string }
//   Authorization: Bearer <user JWT>   (verify_jwt is on)
// - The caller must own the record.
// - source_url defaults to the record's current album_art_url.
// - Only https images from known cover hosts are fetched (no open proxy).
// Returns { url } — the new public URL saved on the record — or { url, skipped }.
import { adminClient, allowedSource, CoverError, isOurUrl, storeCover } from '../_shared/covers.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

const admin = adminClient();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user }, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !user) return json({ error: 'Not signed in' }, 401);

  let body: { record_id?: string; source_url?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }
  if (!body.record_id) return json({ error: 'record_id is required' }, 400);

  const { data: record, error: recError } = await admin
    .from('records')
    .select('id, user_id, album_art_url')
    .eq('id', body.record_id)
    .maybeSingle();
  if (recError) return json({ error: recError.message }, 500);
  if (!record || record.user_id !== user.id) return json({ error: 'Record not found' }, 404);

  const sourceRaw = body.source_url ?? record.album_art_url ?? '';
  if (!body.source_url && isOurUrl(sourceRaw)) return json({ url: sourceRaw, skipped: 'already stored' });
  const source = allowedSource(sourceRaw);
  if (!source) return json({ error: 'Cover URL is missing or not from a supported image host' }, 422);

  let url: string;
  try {
    url = await storeCover(admin, user.id, record.id, source);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof CoverError ? e.status : 500);
  }
  const { error: updError } = await admin
    .from('records')
    .update({ album_art_url: url })
    .eq('id', record.id)
    .eq('user_id', user.id);
  if (updError) return json({ error: updError.message }, 500);

  return json({ url });
});
