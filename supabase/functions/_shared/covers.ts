// Shared by cache-cover (user-triggered) and sync-covers (pg_cron background job).
// Downloads a cover from an allowed image host and stores it in the
// album-covers bucket at <user_id>/<record_id>.<ext>.
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const BUCKET = 'album-covers';
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const ALLOWED_HOSTS = [
  /^i\.discogs\.com$/,
  /^img\.discogs\.com$/,
  /^coverartarchive\.org$/,
  /(^|\.)archive\.org$/,      // Cover Art Archive redirects to archive.org mirrors
  /(^|\.)mzstatic\.com$/,     // iTunes artwork
];

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

export function isOurUrl(url: string): boolean {
  return url.includes(`/storage/v1/object/public/${BUCKET}/`);
}

export function allowedSource(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    return ALLOWED_HOSTS.some((re) => re.test(u.hostname)) ? u : null;
  } catch {
    return null;
  }
}

export class CoverError extends Error {
  constructor(message: string, readonly status: number, readonly permanent: boolean) {
    super(message);
  }
}

/** Download `source` and store it for the record. Returns the versioned public URL. */
export async function storeCover(
  admin: SupabaseClient,
  userId: string,
  recordId: string,
  source: URL,
): Promise<string> {
  let image: Response;
  try {
    image = await fetch(source, {
      signal: AbortSignal.timeout(15_000),
      headers: { 'User-Agent': 'VinylyApp/1.0 +https://vinyly.ai' },
    });
  } catch (e) {
    throw new CoverError(`Could not download cover: ${e instanceof Error ? e.message : e}`, 502, false);
  }
  if (!image.ok) {
    // 404/410 won't fix themselves; 429/5xx might.
    throw new CoverError(`Cover host returned ${image.status}`, 502, image.status === 404 || image.status === 410);
  }
  const type = (image.headers.get('content-type') ?? '').split(';')[0].trim();
  const ext = TYPES[type];
  if (!ext) throw new CoverError(`Not a supported image (${type})`, 422, true);
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) throw new CoverError('Image is empty or too large', 422, true);

  const path = `${userId}/${recordId}.${ext}`;
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType: type, upsert: true, cacheControl: '31536000' });
  if (error) throw new CoverError(error.message, 500, false);

  // Version param so browsers don't show a previously cached cover at the same path.
  const { data } = admin.storage.from(BUCKET).getPublicUrl(path);
  return `${data.publicUrl}?v=${Date.now()}`;
}
