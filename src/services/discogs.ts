/**
 * Discogs API client.
 *
 * Discogs allows 60 requests/minute per IP (a moving 60s window), and the app
 * calls it straight from each user's browser. Earlier versions burst up to 18
 * requests per search (3 sequential searches + 15 parallel release fetches),
 * so a few searches or a bulk art run hit 429s. Now:
 *
 * - Every request goes through one queue: at most ~1 request/second and never
 *   more than WINDOW_MAX in any 60s window. Browsers can't read Discogs'
 *   X-Discogs-Ratelimit-* headers (not exposed via CORS), so we pace ourselves;
 *   on native we also honour the remaining count when the headers are visible.
 * - A 429 pauses the whole queue and retries with backoff; transient 5xx retry once.
 * - Searches make at most 2 requests (vinyl, then any format), US pressings first.
 * - No speculative release fetches: release details are fetched one at a time,
 *   only when needed.
 * - Responses are cached in memory for the session.
 * - On web the token is sent as a query param with no custom headers, so the
 *   browser doesn't send a CORS preflight before every request.
 */
import { Platform } from 'react-native';
import { DiscogsResult, DiscogsSearchResponse, DiscogsRawResult, Track } from '../types';

const BASE_URL = 'https://api.discogs.com';
const TOKEN = process.env.EXPO_PUBLIC_DISCOGS_TOKEN ?? '';
const IS_WEB = Platform.OS === 'web';

const MIN_INTERVAL_MS = 1100;   // ~55 req/min at most, steady
const WINDOW_MS = 60_000;
const WINDOW_MAX = 50;          // stay under Discogs' 60/min with headroom for other tabs
const BACKOFF_MS = [3000, 8000, 20000, 45000];
const TIMEOUT_MS = 15_000;
const CACHE_MAX = 300;

export class DiscogsRateLimitError extends Error {
  constructor() {
    super('Discogs is busy right now. Please wait a minute and try again.');
    this.name = 'DiscogsRateLimitError';
  }
}

// ── Request queue ───────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let chain: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;
let pausedUntil = 0;
const sentAt: number[] = []; // timestamps of requests in the current window

/** Test/diagnostic hook: how many requests have actually been sent. */
export const discogsStats = { sent: 0, rateLimited: 0, cacheHits: 0 };

async function waitForSlot(): Promise<void> {
  for (;;) {
    const now = Date.now();
    while (sentAt.length && now - sentAt[0] > WINDOW_MS) sentAt.shift();
    let wait = Math.max(lastRequestAt + MIN_INTERVAL_MS - now, pausedUntil - now, 0);
    if (sentAt.length >= WINDOW_MAX) wait = Math.max(wait, sentAt[0] + WINDOW_MS - now + 50);
    if (wait <= 0) break;
    await sleep(wait);
  }
  lastRequestAt = Date.now();
  sentAt.push(lastRequestAt);
}

function aborted(signal?: AbortSignal): Error {
  const e = new Error('Aborted');
  e.name = 'AbortError';
  return e;
}

async function sendWithRetry(path: string, signal?: AbortSignal): Promise<unknown> {
  const url = new URL(BASE_URL + path);
  const init: RequestInit = {};
  if (IS_WEB) {
    if (TOKEN) url.searchParams.set('token', TOKEN);
  } else {
    init.headers = { 'User-Agent': 'VinylyApp/1.0 +https://vinyly.ai', Authorization: `Discogs token=${TOKEN}` };
  }

  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw aborted(signal);
    await waitForSlot();
    if (signal?.aborted) throw aborted(signal);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort);
    let response: Response;
    try {
      discogsStats.sent++;
      response = await fetch(url.toString(), { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }

    // Native can see the rate-limit headers; slow down before running out.
    const remaining = Number(response.headers.get('x-discogs-ratelimit-remaining'));
    if (Number.isFinite(remaining) && response.headers.has('x-discogs-ratelimit-remaining') && remaining <= 3) {
      pausedUntil = Math.max(pausedUntil, Date.now() + 15_000);
    }

    if (response.status === 429) {
      discogsStats.rateLimited++;
      const delay = BACKOFF_MS[attempt];
      if (delay === undefined) throw new DiscogsRateLimitError();
      pausedUntil = Math.max(pausedUntil, Date.now() + delay); // pause everyone, not just this request
      continue;
    }
    if (response.status >= 500 && attempt === 0) {
      await sleep(2000);
      continue;
    }
    if (!response.ok) throw new Error(`Discogs error: ${response.status}`);
    return response.json();
  }
}

const cache = new Map<string, unknown>();

/** Queued, rate-limited, cached GET. Requests run one at a time, in order. */
function discogsGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  if (cache.has(path)) {
    discogsStats.cacheHits++;
    return Promise.resolve(cache.get(path) as T);
  }
  const run = chain.then(() => sendWithRetry(path, signal));
  chain = run.catch(() => undefined); // a failure must not block the queue
  return run.then((data) => {
    cache.set(path, data);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
    return data as T;
  });
}

// ── Result mapping ──────────────────────────────────────────────────────────

function toHttps(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/^http:\/\//i, 'https://');
}

function isValidArtUrl(url?: string): boolean {
  if (!url) return false;
  if (!url.startsWith('https://')) return false;
  if (url.includes('spacer')) return false;
  if (url.includes('no-image')) return false;
  return true;
}

function parseCoverImage(result: DiscogsRawResult): string | undefined {
  if (isValidArtUrl(result.cover_image)) return result.cover_image;
  if (isValidArtUrl(result.thumb)) return result.thumb;
  return undefined;
}

function normalizeSearchTerm(term: string): string {
  return term
    .toLowerCase()
    .trim()
    // Remove trailing ", The" / ", A" / ", An" that some databases append
    .replace(/,\s+(the|a|an)$/i, '')
    // Strip characters that confuse Discogs search
    .replace(/['"]/g, '')
    .trim();
}

function parseArtistFromTitle(title: string): { artist: string; album: string } {
  const separatorIndex = title.indexOf(' - ');
  if (separatorIndex !== -1) {
    return {
      artist: title.substring(0, separatorIndex).trim(),
      album: title.substring(separatorIndex + 3).trim(),
    };
  }
  return { artist: '', album: title.trim() };
}

function mapResult(raw: DiscogsRawResult): DiscogsResult {
  const { artist, album } = parseArtistFromTitle(raw.title);
  return {
    id: raw.id,
    title: album || raw.title,
    artist,
    year: raw.year ? parseInt(raw.year, 10) : undefined,
    label: raw.label?.[0],
    thumb: toHttps(raw.thumb),
    cover_image: parseCoverImage(raw),
    genre: raw.genre,
    style: raw.style,
    discogs_id: String(raw.id),
    source: 'discogs',
  };
}

async function fetchSearch(params: URLSearchParams, signal?: AbortSignal): Promise<DiscogsRawResult[]> {
  params.set('per_page', '25');
  const data = await discogsGet<DiscogsSearchResponse>(`/database/search?${params}`, signal);
  return data.results ?? [];
}

/** US pressings first (the family's records are mostly US), otherwise Discogs' order. */
function usFirst(results: DiscogsRawResult[]): DiscogsRawResult[] {
  const us = results.filter((r) => r.country === 'US');
  return us.length ? [...us, ...results.filter((r) => r.country !== 'US')] : results;
}

async function searchReleases(
  query: { artist?: string; album?: string },
  signal?: AbortSignal,
  opts: { keywordFallback?: boolean } = {}
): Promise<DiscogsResult[]> {
  const artist = query.artist ? normalizeSearchTerm(query.artist) : undefined;
  const album = query.album ? normalizeSearchTerm(query.album) : undefined;
  const build = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ type: 'release', ...extra });
    if (artist) p.set('artist', artist);
    if (album) p.set('release_title', album);
    return p;
  };

  // 1. Vinyl, any country (US sorted first). 2. Any format, for miscategorised releases.
  const vinyl = await fetchSearch(build({ format: 'Vinyl' }), signal);
  if (vinyl.length) return usFirst(vinyl).map(mapResult);
  const anyFormat = await fetchSearch(build({}), signal);
  if (anyFormat.length || !opts.keywordFallback) return usFirst(anyFormat).map(mapResult);

  // 3. Keyword search (interactive searches only, where the person picks the
  //    result): the artist/title fields are strict, so classical records
  //    ("Brahms, The Juilliard String Quartet, …") or split credits find nothing.
  const q = [query.artist, query.album].filter(Boolean).join(' ').trim();
  if (!q) return [];
  const keyword = await fetchSearch(new URLSearchParams({ type: 'release', q }), signal);
  return usFirst(keyword.filter((r) => !(r as { format?: string[] }).format?.includes('Unofficial Release'))).map(mapResult);
}

// ── Public API ──────────────────────────────────────────────────────────────

let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let searchController: AbortController | null = null;

/** Debounced search for as-you-type UIs. A newer search cancels an older one still waiting in the queue. */
export function searchDiscogs(
  query: { artist?: string; album?: string },
  callback: (results: DiscogsResult[], error?: string) => void,
  debounceMs = 600
): void {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  searchController?.abort();
  const controller = new AbortController();
  searchController = controller;

  searchDebounceTimer = setTimeout(async () => {
    try {
      const results = await searchReleases(query, controller.signal, { keywordFallback: true });
      if (!controller.signal.aborted) callback(results);
    } catch (e) {
      if (controller.signal.aborted || (e instanceof Error && e.name === 'AbortError')) return;
      callback([], e instanceof Error ? e.message : 'Search failed');
    }
  }, debounceMs);
}

/** Interactive search (the person picks from the results), so the keyword fallback is on. */
export async function searchDiscogsImmediate(query: { artist?: string; album?: string }): Promise<DiscogsResult[]> {
  return searchReleases(query, undefined, { keywordFallback: true });
}

export async function lookupByBarcode(barcode: string): Promise<DiscogsResult[]> {
  const vinyl = await fetchSearch(new URLSearchParams({ barcode, type: 'release', format: 'Vinyl' }));
  if (vinyl.length) return usFirst(vinyl).map(mapResult);
  return usFirst(await fetchSearch(new URLSearchParams({ barcode, type: 'release' }))).map(mapResult);
}

/**
 * Best-effort album art lookup. At most 3 requests: up to 2 searches, plus one
 * release fetch only if no search result has a usable image.
 */
export async function findAlbumArt(query: { artist: string; album: string }): Promise<string | undefined> {
  const results = await searchReleases(query);
  if (results.length === 0) return undefined;

  const withCover = results.slice(0, 10).find((r) => r.cover_image);
  if (withCover?.cover_image) return withCover.cover_image;

  const best = results[0];
  try {
    const details = await fetchReleaseDetails(best.discogs_id);
    if (details.cover_image) return details.cover_image;
  } catch {
    // fall through to thumb
  }
  return best.thumb ?? undefined;
}

export async function fetchReleaseDetails(discogsId: string): Promise<{
  artist: string;
  label?: string;
  year?: number;
  cover_image?: string;
  tracklist: Track[];
}> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await discogsGet<any>(`/releases/${encodeURIComponent(discogsId)}`);
  return {
    artist: data.artists?.[0]?.name ?? '',
    label: data.labels?.[0]?.name,
    year: data.year,
    cover_image: isValidArtUrl(data.images?.[0]?.uri) ? data.images[0].uri : undefined,
    // Discogs includes side headings ("Side A") as type_ "heading"; keep real tracks only.
    tracklist: (data.tracklist ?? [])
      .filter((t: { type_?: string }) => !t.type_ || t.type_ === 'track')
      .map((t: { position?: string; title: string; duration?: string }, i: number) => ({
        position: t.position || String(i + 1),
        title: t.title,
        duration: t.duration || undefined,
      })),
  };
}
