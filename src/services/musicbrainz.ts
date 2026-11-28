/**
 * MusicBrainz + Cover Art Archive client — the backup source when Discogs
 * finds nothing or fails, and a tracklist source for records not linked to
 * Discogs.
 *
 * - MusicBrainz allows ~1 request/second per IP and sends CORS headers, so
 *   it's called from the browser through its own queue (≥1.1 s apart).
 * - It often answers 503 when its servers are busy ("global" rate limit,
 *   not caused by us): we wait Retry-After (or a backoff) and retry.
 * - Results are albums ("release groups"), not pressings: they carry the
 *   original release year and a canonical cover from Cover Art Archive.
 * - Browsers can't set User-Agent; MusicBrainz identifies browser apps by
 *   Origin. Native sends a descriptive User-Agent.
 */
import { Platform } from 'react-native';
import { DiscogsResult, Track } from '../types';

const MB = 'https://musicbrainz.org/ws/2';
const CAA = 'https://coverartarchive.org';
const MIN_INTERVAL_MS = 1100;
const RETRY_MS = [2000, 4000, 8000, 12000];
const TIMEOUT_MS = 15_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let chain: Promise<unknown> = Promise.resolve();
let lastAt = 0;
const cache = new Map<string, unknown>();

/** Test/diagnostic hook. */
export const musicbrainzStats = { sent: 0, busy: 0 };

async function send(url: string): Promise<unknown> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (Platform.OS !== 'web') headers['User-Agent'] = 'VinylyApp/1.0 ( https://vinyly.ai )';
  for (let attempt = 0; ; attempt++) {
    const wait = lastAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastAt = Date.now();
    musicbrainzStats.sent++;
    let res: Response;
    try {
      res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      if (attempt < 2) { await sleep(RETRY_MS[attempt]); continue; }
      throw e;
    }
    if (res.status === 503 || res.status === 429) {
      musicbrainzStats.busy++;
      const delay = RETRY_MS[attempt];
      if (delay === undefined) throw new Error('MusicBrainz is busy right now. Please try again later.');
      const retryAfter = Number(res.headers.get('retry-after')) * 1000;
      await sleep(Math.max(delay, Number.isFinite(retryAfter) ? retryAfter : 0));
      continue;
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`MusicBrainz error: ${res.status}`);
    return res.json();
  }
}

/** Queued, cached GET (MusicBrainz web service, JSON). */
function mbGet<T>(path: string): Promise<T | null> {
  const url = `${MB}${path}${path.includes('?') ? '&' : '?'}fmt=json`;
  if (cache.has(url)) return Promise.resolve(cache.get(url) as T);
  const run = chain.then(() => send(url));
  chain = run.catch(() => undefined);
  return run.then((data) => {
    cache.set(url, data);
    if (cache.size > 200) cache.delete(cache.keys().next().value as string);
    return data as T | null;
  });
}

// ── Lucene query helpers ────────────────────────────────────────────────────

function quote(term: string): string {
  return `"${term.replace(/[\\"]/g, ' ').replace(/\s+/g, ' ').trim()}"`;
}

/** Comparison form: accents (Beyoncé = Beyonce), case, "The", "&"/"and", punctuation. */
function normalize(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// ── Types (subset of the MusicBrainz JSON) ──────────────────────────────────

interface MbArtistCredit { name: string; joinphrase?: string }
interface MbReleaseGroup {
  id: string;
  title: string;
  score?: number;
  'first-release-date'?: string;
  'primary-type'?: string;
  'secondary-types'?: string[];
  'artist-credit'?: MbArtistCredit[];
}
interface MbRelease {
  id: string;
  title: string;
  date?: string;
  country?: string;
  score?: number;
  'artist-credit'?: MbArtistCredit[];
  'release-group'?: { id: string; 'primary-type'?: string };
  'label-info'?: { label?: { name: string } }[];
  media?: { position?: number; format?: string; tracks?: MbTrack[] }[];
}
interface MbTrack { number?: string; position?: number; title: string; length?: number | null }

function artistName(credit?: MbArtistCredit[]): string {
  return (credit ?? []).map((c) => c.name + (c.joinphrase ?? '')).join('').trim();
}

function yearOf(date?: string): number | undefined {
  const y = date ? parseInt(date.slice(0, 4), 10) : NaN;
  return Number.isFinite(y) ? y : undefined;
}

export function coverUrl(releaseGroupId: string, size: 250 | 500 | 1200 = 500): string {
  return `${CAA}/release-group/${releaseGroupId}/front-${size}`;
}

function toResult(g: { id: string; title: string; artist: string; date?: string; label?: string }): DiscogsResult {
  return {
    id: g.id,
    title: g.title,
    artist: g.artist,
    year: yearOf(g.date),
    label: g.label,
    thumb: coverUrl(g.id, 250),
    cover_image: coverUrl(g.id, 500),
    discogs_id: '',
    source: 'musicbrainz',
    musicbrainz_id: g.id,
  };
}

// ── Public API ──────────────────────────────────────────────────────────────

/** Albums matching artist/title, best first. Studio albums before compilations/live. */
export async function searchAlbums(query: { artist?: string; album?: string }): Promise<DiscogsResult[]> {
  const parts: string[] = [];
  if (query.album?.trim()) parts.push(`releasegroup:${quote(query.album)}`);
  if (query.artist?.trim()) parts.push(`artist:${quote(query.artist)}`);
  if (!parts.length) return [];
  const data = await mbGet<{ 'release-groups'?: MbReleaseGroup[] }>(
    `/release-group?query=${encodeURIComponent(parts.join(' AND '))}&limit=15`
  );
  const groups = (data?.['release-groups'] ?? []).filter((g) => (g.score ?? 0) >= 60);
  const rank = (g: MbReleaseGroup) =>
    (g['primary-type'] === 'Album' ? 0 : 1) + ((g['secondary-types'] ?? []).length ? 1 : 0);
  return groups
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || rank(a) - rank(b))
    .map((g) => toResult({ id: g.id, title: g.title, artist: artistName(g['artist-credit']), date: g['first-release-date'] }));
}

/** Albums whose pressing has this UPC/EAN barcode. */
export async function lookupBarcode(barcode: string): Promise<DiscogsResult[]> {
  const digits = barcode.replace(/\D/g, '');
  if (!digits) return [];
  const data = await mbGet<{ releases?: MbRelease[] }>(`/release?query=${encodeURIComponent(`barcode:${digits}`)}&limit=10`);
  const seen = new Set<string>();
  const out: DiscogsResult[] = [];
  for (const r of data?.releases ?? []) {
    const groupId = r['release-group']?.id;
    if (!groupId || seen.has(groupId)) continue;
    seen.add(groupId);
    out.push(toResult({
      id: groupId,
      title: r.title,
      artist: artistName(r['artist-credit']),
      date: r.date,
      label: r['label-info']?.[0]?.label?.name,
    }));
  }
  return out;
}

/**
 * The best album match, only if it's clearly the same album (title and
 * artist match after normalising). Used for automatic lookups where nobody
 * picks from a list.
 */
export async function findAlbum(query: { artist: string; album: string }): Promise<DiscogsResult | undefined> {
  const results = await searchAlbums(query);
  const wantTitle = normalize(query.album);
  const wantArtist = normalize(query.artist);
  return results.find((r) => normalize(r.title) === wantTitle && normalize(r.artist).includes(wantArtist));
}

/** Front cover URL for an album, if Cover Art Archive has one (one CAA request, not MusicBrainz). */
export async function findCover(releaseGroupId: string): Promise<string | undefined> {
  try {
    const res = await fetch(`${CAA}/release-group/${releaseGroupId}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return undefined;
    const data = await res.json();
    return data?.images?.some((i: { front?: boolean }) => i.front) ? coverUrl(releaseGroupId, 500) : undefined;
  } catch {
    return undefined;
  }
}

function formatLength(ms?: number | null): string | undefined {
  if (!ms) return undefined;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Tracklist for an album: an official release, preferring a vinyl pressing. */
export async function getTracklist(releaseGroupId: string): Promise<Track[] | null> {
  const data = await mbGet<{ releases?: MbRelease[] }>(
    `/release?release-group=${encodeURIComponent(releaseGroupId)}&status=official&inc=recordings+media&limit=10`
  );
  const releases = (data?.releases ?? []).filter((r) => r.media?.some((m) => m.tracks?.length));
  const isVinyl = (r: MbRelease) => (r.media ?? []).some((m) => /vinyl/i.test(m.format ?? ''));
  // Track "numbers" are free text in MusicBrainz ("A1", "1", sometimes "ONE 1").
  const sideNumbered = (r: MbRelease) =>
    (r.media ?? []).every((m) => (m.tracks ?? []).every((t) => /^[A-Z]\d+$/i.test(t.number ?? '')));
  const release =
    releases.find((r) => isVinyl(r) && sideNumbered(r)) ?? releases.find(isVinyl) ?? releases[0];
  if (!release?.media?.length) return null;
  const useNumbers = sideNumbered(release);
  const tracks: Track[] = [];
  for (const m of release.media) {
    for (const t of m.tracks ?? []) {
      // Use "A1"-style numbers when the whole release has them; otherwise number 1..N.
      tracks.push({
        position: useNumbers ? (t.number as string).toUpperCase() : String(tracks.length + 1),
        title: t.title,
        duration: formatLength(t.length),
      });
    }
  }
  return tracks.length ? tracks : null;
}
