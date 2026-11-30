// Apple's free, keyless iTunes Search API: an album's Apple Music page and
// its official cover art. Shared by apple-music (the "Listen:" link and the
// app's cover fallback) and enrich-records (background cover fallback).

/** Like the database's norm_music: accents, case, leading "The", "&", punctuation, Discogs " (3)". */
export function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\s+\(\d+\)$/, '').replace(/&/g, ' and ').replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
/** Album titles on Apple often add "(Deluxe Edition)", " - EP", "[Remastered]". */
function bareTitle(s: string): string {
  return norm(s.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+-\s+(ep|single)$/i, ''));
}

type Hit = { artistName: string; collectionName: string; collectionViewUrl: string; artworkUrl100?: string; wrapperType?: string };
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

/**
 * Match strength for one Apple album: 3 = same title, 2 = same title once
 * "(Deluxe…)", "[Remastered]", " - EP" are dropped, 1 = Apple's title adds
 * words after ours (good enough for a link, not for a cover), 0 = no.
 */
function score(h: Hit, artist: string, album: string): number {
  if (!h.collectionViewUrl || !sameArtist(artist, h.artistName)) return 0;
  const ht = norm(h.collectionName), htb = bareTitle(h.collectionName);
  if (ht === norm(album)) return 3;
  const tb = bareTitle(album);
  if (htb === tb) return 2;
  if (tb.length >= 6 && htb.startsWith(tb + ' ')) return 1;
  return 0;
}

/** Best album; on a tie, the title closest in length to ours, then Apple's order. */
function pick(hits: Hit[], artist: string, album: string): { hit: Hit; score: number } | null {
  let best: Hit | null = null, bestScore = 0, bestExtra = Infinity;
  for (const h of hits) {
    const sc = score(h, artist, album);
    const extra = Math.abs(h.collectionName.length - album.length);
    if (sc > bestScore || (sc === bestScore && sc > 0 && extra < bestExtra)) { best = h; bestScore = sc; bestExtra = extra; }
  }
  return best ? { hit: best, score: bestScore } : null;
}

const clean = (u: string) => { const x = new URL(u); x.searchParams.delete('uo'); return x.toString(); };
/** Apple's 100 px artwork URL asks for any size: 1000×1000 is the official cover. */
const bigArt = (u?: string) => (u && /\/\d+x\d+bb\.(jpg|png)$/.test(u) ? u.replace(/\/\d+x\d+bb\.(jpg|png)$/, '/1000x1000bb.jpg') : undefined);

/** Letters, digits and spaces only: Apple's search finds nothing for "For Emma, Forever Ago" with the comma. */
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ')
  .replace(/[^\p{L}\p{N}']+/gu, ' ').replace(/\s+/g, ' ').trim();

export interface AppleMatch {
  /** Album page (or the artist's page when Apple doesn't have that album); null if nothing. */
  url: string | null;
  /** Official cover, 1000 px — only for a sure match (same artist, same title). */
  art: string | null;
}

/**
 * 1. Search "<artist> <album>" (finds most). 2. If nothing fits: find the
 * artist and look through all their albums (Apple's combined search misses
 * some, e.g. Bon Iver – For Emma, Forever Ago). 3. Else the artist's page.
 */
export async function findAppleAlbum(artist: string, album: string): Promise<AppleMatch> {
  const cleanArtist = artist.replace(/\s+\(\d+\)$/, '').replace(/\*+$/, '');
  const found = (m: { hit: Hit; score: number }): AppleMatch => ({
    url: clean(m.hit.collectionViewUrl),
    art: m.score >= 2 ? bigArt(m.hit.artworkUrl100) ?? null : null,
  });
  const hits = await itunes('search', { term: plain(`${cleanArtist} ${album}`).slice(0, 200), entity: 'album', limit: '25' });
  const first = pick(hits, cleanArtist, album);
  if (first && first.score >= 2) return found(first);
  const artists = (await itunes('search', { term: plain(cleanArtist), entity: 'musicArtist', attribute: 'artistTerm', limit: '5' }))
    .filter((x) => x.artistId && norm(x.artistName) === norm(cleanArtist));
  for (const x of artists.slice(0, 2)) {
    const albums = (await itunes('lookup', { id: String(x.artistId), entity: 'album', limit: '200' }))
      .filter((h) => h.wrapperType === 'collection');
    const m = pick(albums, cleanArtist, album);
    if (m && m.score >= (first?.score ?? 0)) return found(m);
  }
  if (first) return found(first);
  // Not on Apple Music under this title (compilations, box sets…): the
  // artist's page beats a search link, which lands on the Music app's home
  // screen on iPhones.
  const page = artists[0]?.artistLinkUrl;
  return { url: page ? clean(page) : null, art: null };
}
