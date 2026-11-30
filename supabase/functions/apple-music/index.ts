// apple-music: the Apple Music page for an album, for the "Listen:" row.
//
// Apple Music's web search link (music.apple.com/us/search?term=…) opens the
// Music app on iPhones but drops the search (owner, Nov 30 2026), so we link
// to the album itself: looked up with the free, keyless iTunes Search API and
// remembered in public.apple_music_links (no match = null, re-tried after 7
// days). Open to signed-out visitors too (public pages), so verify_jwt is off.
//
// POST { artist, album }  →  { url: "https://music.apple.com/us/album/…" | null }
// (the artist's page when Apple has the artist but not that album; null for
// "Various" and unknown artists — the app then keeps its search link).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

/** Like the database's norm_music: accents, case, leading "The", "&", punctuation, Discogs " (3)". */
function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\s+\(\d+\)$/, '').replace(/&/g, ' and ').replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
/** Album titles on Apple often add "(Deluxe Edition)", " - EP", "[Remastered]". */
function bareTitle(s: string): string {
  return norm(s.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+-\s+(ep|single)$/i, ''));
}

type Hit = { artistName: string; collectionName: string; collectionViewUrl: string; wrapperType?: string };
type ArtistHit = { artistName: string; artistId: number; artistLinkUrl?: string; wrapperType?: string };

const ITUNES = 'https://itunes.apple.com';
async function itunes(path: string, params: Record<string, string>) {
  const r = await fetch(`${ITUNES}/${path}?${new URLSearchParams({ country: 'us', ...params })}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`iTunes ${r.status}`);
  return ((await r.json())?.results ?? []) as (Hit & ArtistHit)[];
}

/** Same artist: equal after normalising, or ours plus a band ("Prince" → "Prince & The Revolution"). */
function sameArtist(ours: string, theirs: string): boolean {
  const a = norm(ours), b = norm(theirs);
  return a === b || (a.length >= 4 && (b.startsWith(a + ' ') || a.startsWith(b + ' ')));
}

/** The best album for our title among one artist's albums (or a search's results). */
function pick(hits: Hit[], artist: string, album: string): string | null {
  const t = norm(album), tb = bareTitle(album);
  const score = (h: Hit) => {
    if (!h.collectionViewUrl || !sameArtist(artist, h.artistName)) return 0;
    const ht = norm(h.collectionName), htb = bareTitle(h.collectionName);
    if (ht === t) return 3;
    if (htb === tb) return 2;
    // Apple's title adds words after ours ("Goodbye Yellow Brick Road" →
    // "... (40th Anniversary)" already stripped; "Rocks the House" etc.).
    if (tb.length >= 6 && htb.startsWith(tb + ' ')) return 1;
    return 0;
  };
  // Best score; on a tie, the title closest in length to ours, then Apple's
  // own order (e.g. "Abbey Road (2019 Mix)" before "(Remastered)").
  let best: Hit | null = null, bestScore = 0, bestExtra = Infinity;
  for (const h of hits) {
    const sc = score(h);
    const extra = Math.abs(h.collectionName.length - album.length);
    if (sc > bestScore || (sc === bestScore && sc > 0 && extra < bestExtra)) { best = h; bestScore = sc; bestExtra = extra; }
  }
  if (!best) return null;
  const u = new URL(best.collectionViewUrl);
  u.searchParams.delete('uo');
  return u.toString();
}

/** Letters, digits and spaces only: Apple's search finds nothing for "For Emma, Forever Ago" with the comma. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ')
  .replace(/[^\p{L}\p{N}']+/gu, ' ').replace(/\s+/g, ' ').trim();

/**
 * 1. Search "<artist> <album>" (finds most). 2. If nothing fits: find the
 * artist and look through all their albums (Apple's combined search misses
 * some, e.g. Bon Iver – For Emma, Forever Ago).
 */
async function findAlbum(artist: string, album: string): Promise<string | null> {
  const cleanArtist = artist.replace(/\s+\(\d+\)$/, '').replace(/\*+$/, '');
  const hits = await itunes('search', { term: plain(`${cleanArtist} ${album}`).slice(0, 200), entity: 'album', limit: '25' });
  const first = pick(hits, cleanArtist, album);
  if (first) return first;
  const artists = (await itunes('search', { term: plain(cleanArtist), entity: 'musicArtist', attribute: 'artistTerm', limit: '5' }))
    .filter((x) => x.artistId && norm(x.artistName) === norm(cleanArtist));
  for (const x of artists.slice(0, 2)) {
    const albums = (await itunes('lookup', { id: String(x.artistId), entity: 'album', limit: '200' }))
      .filter((h) => h.wrapperType === 'collection');
    const found = pick(albums, cleanArtist, album);
    if (found) return found;
  }
  // Not on Apple Music under this title (compilations, box sets…): the
  // artist's page beats a search link, which lands on the Music app's home
  // screen on iPhones.
  const page = artists[0]?.artistLinkUrl;
  if (page) { const u = new URL(page); u.searchParams.delete('uo'); return u.toString(); }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const { artist, album, debug } = await req.json().catch(() => ({}));
  if (typeof artist !== 'string' || typeof album !== 'string' || !artist.trim() || !album.trim()) {
    return json({ error: 'artist and album are required' }, 400);
  }
  const key = `${norm(artist)}|${norm(album)}`.slice(0, 300);

  const { data: cached } = await admin.from('apple_music_links').select('url, checked_at').eq('key', key).maybeSingle();
  if (!debug && cached && (cached.url || Date.now() - new Date(cached.checked_at).getTime() < 7 * 864e5)) {
    return json({ url: cached.url });
  }

  try {
    const url = await findAlbum(artist, album);
    if (debug) return json({ url });
    await admin.from('apple_music_links').upsert({ key, url, checked_at: new Date().toISOString() });
    return json({ url });
  } catch (e) {
    return json({ url: null, error: e instanceof Error ? e.message : String(e) });
  }
});
