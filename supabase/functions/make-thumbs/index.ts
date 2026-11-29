// make-thumbs: background job, run every minute by pg_cron (job "make-thumbs").
// Makes a small JPEG next to every image in our storage, so the app never
// shows full-size covers/photos as thumbnails AND never uses Supabase's paid
// image transformations:
//   album-covers/<user>/<record>.jpg?v=123  → <record>.123.thumb.jpg (400×400) + <record>.123.sm.jpg (200×200)
//   profile-images/<user>/profile.jpg?t=456 → profile.456.thumb.jpg (256×256) + profile.456.sm.jpg (128×128)
// The version (?v= / ?t= in the saved URL) is in the name, so a replaced image
// gets a new thumbnail and browsers can cache thumbnails forever. Which images
// need one comes from RPC thumbs_todo (images used by records/profiles that
// have no thumbnail for their current version). The app (src/services/images.ts) uses the
// thumbnail and falls back to the original until it exists.
// Failures: table thumb_failures, given up after 3 tries per image.
//
// Auth: header x-sync-secret, same Vault secret as sync-covers.
import { decode, Image } from 'https://deno.land/x/imagescript@1.3.0/mod.ts';
import { adminClient } from '../_shared/covers.ts';

const BATCH = 8;
const SIZE: Record<string, number> = { 'album-covers': 400, 'profile-images': 256 };
const admin = adminClient();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function upload(bucket: string, name: string, img: Image): Promise<number> {
  const jpeg = await img.encodeJPEG(78);
  const { error } = await admin.storage
    .from(bucket)
    .upload(name, jpeg, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' });
  if (error) throw new Error(`upload: ${error.message}`);
  return jpeg.byteLength;
}

/** Two sizes per image: <base>.<ver>.thumb.jpg (400/256) and <base>.<ver>.sm.jpg (half that). */
async function makeThumb(bucket: string, name: string, thumbName: string): Promise<number> {
  const { data: blob, error } = await admin.storage.from(bucket).download(name);
  if (error || !blob) throw new Error(`download: ${error?.message ?? 'empty'}`);
  const decoded = await decode(new Uint8Array(await blob.arrayBuffer()));
  if (!(decoded instanceof Image)) throw new Error('not a still image');
  const size = SIZE[bucket] ?? 400;
  // Centre-crop to a square, then shrink (never enlarge).
  const side = Math.min(decoded.width, decoded.height);
  const square = decoded.crop(Math.floor((decoded.width - side) / 2), Math.floor((decoded.height - side) / 2), side, side);
  const big = side > size ? square.clone().resize(size, size) : square.clone();
  const small = side > size / 2 ? square.clone().resize(size / 2, size / 2) : square.clone();
  let bytes = await upload(bucket, thumbName, big);
  bytes += await upload(bucket, thumbName.replace(/\.thumb\.jpg$/, '.sm.jpg'), small);
  return bytes;
}

Deno.serve(async (req) => {
  const candidate = req.headers.get('x-sync-secret') ?? '';
  const { data: ok } = candidate ? await admin.rpc('cover_sync_secret_matches', { candidate }) : { data: false };
  if (!ok) return json({ error: 'Forbidden' }, 403);

  const { data: todo, error } = await admin.rpc('thumbs_todo', { max_rows: BATCH });
  if (error) return json({ error: error.message }, 500);

  let made = 0, failed = 0, bytes = 0;
  for (const t of (todo ?? []) as { bucket_id: string; name: string; thumb_name: string }[]) {
    try {
      bytes += await makeThumb(t.bucket_id, t.name, t.thumb_name);
      made++;
      await admin.from('thumb_failures').delete().eq('bucket_id', t.bucket_id).eq('name', t.name);
    } catch (e) {
      failed++;
      const { data: prev } = await admin.from('thumb_failures').select('tries')
        .eq('bucket_id', t.bucket_id).eq('name', t.name).maybeSingle();
      await admin.from('thumb_failures').upsert({
        bucket_id: t.bucket_id, name: t.name, tries: (prev?.tries ?? 0) + 1,
        last_error: (e instanceof Error ? e.message : String(e)).slice(0, 300), updated_at: new Date().toISOString(),
      });
    }
  }
  return json({ checked: (todo ?? []).length, made, failed, kb: Math.round(bytes / 1024) });
});
