/**
 * Small images for thumbnails. Covers and profile photos in our Supabase
 * storage are stored full size (often 100–900 KB); Supabase's image
 * transformation endpoint serves a resized WebP instead (a 170 px cover tile
 * is ~10 KB). Supabase Pro includes 100 source images a month, then about
 * $5 per 1,000; transformed images are cached by Supabase's CDN.
 *
 * Anything not in our storage (e.g. a Discogs URL not copied yet) is
 * returned unchanged.
 */
const OBJECT_PATH = '/storage/v1/object/public/';
const RENDER_PATH = '/storage/v1/render/image/public/';

/** Pixel sizes we request, so the CDN cache is shared between screens. */
const STEPS = [64, 128, 256, 384, 512, 768];

/** `displaySize` is the on-screen size in CSS pixels; 2× is requested for sharp phone screens. */
export function thumbUrl(url: string | null | undefined, displaySize: number): string | undefined {
  if (!url) return undefined;
  if (!url.includes(OBJECT_PATH)) return url;
  const want = Math.ceil(displaySize * 2);
  const px = STEPS.find((s) => s >= want) ?? STEPS[STEPS.length - 1];
  const [base, query] = url.split('?');
  const params = new URLSearchParams(query ?? ''); // keeps ?v= (changes when the cover changes)
  params.set('width', String(px));
  params.set('height', String(px));
  params.set('resize', 'cover');
  params.set('quality', '70');
  return `${base.replace(OBJECT_PATH, RENDER_PATH)}?${params}`;
}
