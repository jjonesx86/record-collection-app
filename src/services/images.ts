/**
 * Small images for thumbnails, at no cost: background job `make-thumbs`
 * stores a small JPEG next to every image in our storage
 *   album-covers/<user>/<record>.jpg?v=123  → <record>.123.thumb.jpg (400) + .sm.jpg (200)
 *   profile-images/<user>/profile.jpg?t=456 → profile.456.thumb.jpg (256) + .sm.jpg (128)
 * Originals are 100–900 KB; thumbnails ~20–40 KB.
 *
 * We deliberately do NOT use Supabase's image transformation endpoint
 * (/storage/v1/render/…): it's billed per image, and the owner wants no
 * charges for this site.
 *
 * A brand-new image has no thumbnail for up to a minute: callers must fall
 * back to the original when the thumbnail fails to load (AlbumArtImage and
 * Thumb do).
 */
const OBJECT_PATH = '/storage/v1/object/public/';
const THUMB_SIZE: Record<string, number> = { 'album-covers': 400, 'profile-images': 256 };
/** The small copy (.sm.jpg) is half the size: 200 px covers, 128 px photos. */

/**
 * The stored thumbnail for one of our storage images, when it's big enough
 * for `displaySize` CSS pixels on a 2× screen; otherwise the original. Other
 * URLs (e.g. a Discogs cover not copied yet) are returned unchanged.
 */
export function thumbUrl(url: string | null | undefined, displaySize: number): string | undefined {
  if (!url) return undefined;
  const i = url.indexOf(OBJECT_PATH);
  if (i === -1) return url;
  const bucket = url.slice(i + OBJECT_PATH.length).split('/')[0];
  const size = THUMB_SIZE[bucket];
  if (!size || displaySize * 2 > size * 1.1) return url;
  const [path, query] = url.split('?');
  if (/\.(thumb|sm)\.jpg$/.test(path)) return url;
  // The thumbnail's name includes the original's version (?v= on covers, ?t= on
  // profile photos), so a replaced image never shows an old cached thumbnail.
  // Must match RPC thumbs_todo:  <path>.jpg?v=123 → <path>.123.thumb.jpg
  const ver = /(?:^|&)[vt]=(\d+)/.exec(query ?? '')?.[1] ?? '0';
  // Small copy for small tiles (covers shown at ≤ 110 px, photos ≤ 70 px).
  const small = displaySize * 2 <= (size / 2) * 1.1;
  return path.replace(/\.[A-Za-z0-9]+$/, '') + `.${ver}.${small ? 'sm' : 'thumb'}.jpg`;
}
