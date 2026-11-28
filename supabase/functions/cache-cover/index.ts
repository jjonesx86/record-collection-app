// cache-cover: copy a record's cover image into our own Supabase Storage
// (bucket "album-covers") and point the record at it.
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
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const BUCKET = 'album-covers';
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_HOSTS = [
  /^i\.discogs\.com$/,
  /^img\.discogs\.com$/,
  /^coverartarchive\.org$/,
  /(^|\.)archive\.org$/,      // Cover Art Archive redirects to archive.org mirrors
  /(^|\.)mzstatic\.com$/,     // iTunes artwork
];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

function isOurUrl(url: string) {
  return url.includes(`/storage/v1/object/public/${BUCKET}/`);
}

function allowedSource(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    return ALLOWED_HOSTS.some((re) => re.test(u.hostname)) ? u : null;
  } catch {
    return null;
  }
}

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

  let image: Response;
  try {
    image = await fetch(source, { signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'VinylyApp/1.0 +https://vinyly.ai' } });
  } catch (e) {
    return json({ error: `Could not download cover: ${e instanceof Error ? e.message : e}` }, 502);
  }
  if (!image.ok) return json({ error: `Cover host returned ${image.status}` }, 502);
  const type = (image.headers.get('content-type') ?? '').split(';')[0].trim();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return json({ error: `Not a supported image (${type})` }, 422);
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return json({ error: 'Image is empty or too large' }, 422);

  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${user.id}/${record.id}.${ext}`;
  const { error: upError } = await admin.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType: type, upsert: true, cacheControl: '31536000' });
  if (upError) return json({ error: upError.message }, 500);

  // Version param so browsers don't show a previously cached cover at the same path.
  const { data: pub } = admin.storage.from(BUCKET).getPublicUrl(path);
  const url = `${pub.publicUrl}?v=${Date.now()}`;
  const { error: updError } = await admin
    .from('records')
    .update({ album_art_url: url })
    .eq('id', record.id)
    .eq('user_id', user.id);
  if (updError) return json({ error: updError.message }, 500);

  return json({ url });
});
