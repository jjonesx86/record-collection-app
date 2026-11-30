// enrich-records: background "fill in missing details" job, run by pg_cron.
//
// For a few records per run that are missing year / label / genre / cover:
//   1. linked to Discogs (discogs_id)      → read that release        → confident
//   2. Discogs search, exact artist+title  → that release             → confident
//      Discogs search, close match         → suggestion for the owner
//      nothing? Discogs keyword search     → suggestion for the owner
//   3. MusicBrainz album, exact match      → year (+ CAA cover)       → confident
//   4. still no cover? Apple (iTunes), same artist + same title → cover only
// Confident matches fill EMPTY fields only — existing values are never changed.
// Uncertain matches are stored in record_enrichment.suggestion for the owner to
// accept or skip in the app. Year = original release year (Discogs master year,
// else MusicBrainz first-release-date, else the pressing's year).
//
// Each run also saves tracklists for up to TRACK_BATCH records that have none
// yet (records.tracklist null): the linked Discogs release, else MusicBrainz
// (saved id, or an exact artist+title match). [] = looked, none found. Errors
// count in records.tracklist_tries; given up after MAX_TRIES. A DB trigger
// clears tracklist when artist/album/discogs_id change, so those get redone.
//
// Auth: header x-sync-secret (same Vault secret as sync-covers).
// Optional body { "user_id": "<uuid>" } limits a run to one user (testing).
import { adminClient } from '../_shared/covers.ts';
import { findAppleAlbum } from '../_shared/apple.ts';

const BATCH = 4;
const TRACK_BATCH = 6;
const MAX_TRIES = 3;
const UA = 'VinylyApp/1.0 ( https://vinyly.ai )';
const admin = adminClient();

class RateLimited extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

// ── Paced HTTP clients (one request at a time, ≥1.1 s apart per service) ──────
const lastCall: Record<string, number> = {};
async function paced(service: string, url: string, headers: Record<string, string>): Promise<Response> {
  const wait = (lastCall[service] ?? 0) + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall[service] = Date.now();
  return fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
}

let discogsToken = '';
async function discogs<T>(path: string): Promise<T | null> {
  const url = `https://api.discogs.com${path}${path.includes('?') ? '&' : '?'}token=${discogsToken}`;
  const res = await paced('discogs', url, { 'User-Agent': UA });
  if (res.status === 429) throw new RateLimited('Discogs rate limit');
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Discogs ${res.status}`);
  return res.json();
}

async function musicbrainz<T>(path: string): Promise<T | null> {
  const url = `https://musicbrainz.org/ws/2${path}${path.includes('?') ? '&' : '?'}fmt=json`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await paced('mb', url, { 'User-Agent': UA, Accept: 'application/json' });
    if (res.status === 503 || res.status === 429) { await sleep(2000 * (attempt + 1)); continue; }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`MusicBrainz ${res.status}`);
    return res.json();
  }
  // Still busy: an error (retried on a later run), not "nothing found".
  throw new Error('MusicBrainz busy');
}

// ── Matching ───────────────────────────────────────────────────────────────────
/** Exact-comparison form: case, punctuation, "the", "&"/"and", Discogs "(2)" suffixes. */
function norm(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')  // Beyoncé → Beyonce
    .toLowerCase()
    .replace(/\s*\(\d+\)\s*$/, '')       // Discogs artist disambiguation "Prince (2)"
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
/** Loose form for suggestions: also drops bracketed extras like "(Remastered)". */
function loose(s: string): string {
  return norm(s.replace(/\s*[\(\[][^\)\]]*[\)\]]/g, ' '));
}
function similar(a: string, b: string): boolean {
  const x = loose(a), y = loose(b);
  if (!x || !y) return false;
  if (x === y) return true;
  // One title inside the other counts only for real titles (≥ 6 chars, whole
  // words), so "HER" doesn't match "I Used To Know Her".
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length >= 6 && ` ${long} `.includes(` ${short} `)) return true;
  const ta = new Set(x.split(' ')), tb = new Set(y.split(' '));
  const inter = [...ta].filter((t) => tb.has(t)).length;
  return inter / new Set([...ta, ...tb]).size >= 0.6;
}

/** "Digital Records (6)" → "Digital Records"; "Not On Label (…)" → "Self-released". */
function cleanLabel(name?: string): string | undefined {
  const n = name?.replace(/\s*\(\d+\)\s*$/, '').trim();
  if (!n) return undefined;
  return /^not on label/i.test(n) ? 'Self-released' : n;
}

const isHttps = (u?: string | null) => !!u && /^https:\/\//i.test(u);
const validImage = (u?: string) => !!u && u.startsWith('https://') && !u.includes('spacer') && !u.includes('no-image');

interface Rec {
  id: string; user_id: string; artist: string; album: string;
  year: number | null; label: string | null; genre: string | null;
  album_art_url: string | null; discogs_id: string | null; musicbrainz_id: string | null;
}
type Fields = Partial<Pick<Rec, 'year' | 'label' | 'genre' | 'album_art_url' | 'discogs_id' | 'musicbrainz_id'>>;
interface Candidate {
  fields: Fields; // everything the source knows, before filtering to empty fields
  match: { artist: string; title: string; year?: number };
  source: 'discogs' | 'musicbrainz' | 'apple';
}

/** Keep only fields that are empty on the record. */
function onlyMissing(rec: Rec, f: Fields): Fields {
  const out: Fields = {};
  if (!rec.year && f.year) out.year = f.year;
  if (!rec.label && f.label) out.label = f.label;
  if (!rec.genre && f.genre) out.genre = f.genre;
  if (!isHttps(rec.album_art_url) && f.album_art_url) out.album_art_url = f.album_art_url;
  if (!rec.discogs_id && f.discogs_id) out.discogs_id = f.discogs_id;
  if (!rec.musicbrainz_id && f.musicbrainz_id) out.musicbrainz_id = f.musicbrainz_id;
  return out;
}
const DETAIL_KEYS = ['year', 'label', 'genre', 'album_art_url'] as const;
const hasDetail = (f: Fields) => DETAIL_KEYS.some((k) => f[k] != null);

/**
 * Year = the album's ORIGINAL year (Discogs master). Label = the pressing's own
 * record label (the family mostly owns US pressings, whose label often differs
 * from the UK original). Only when the pressing's data is incomplete (no label,
 * or no year — e.g. a Houses of the Holy entry listing only its publisher) is
 * the label taken from the master's main (original) release instead.
 */
// deno-lint-ignore no-explicit-any
async function original(masterId: any, fallback: { year?: number; label?: string }): Promise<{ year?: number; label?: string }> {
  const pressingComplete = !!(fallback.year && fallback.year > 0 && cleanLabel(fallback.label));
  let year = fallback.year && fallback.year > 0 ? fallback.year : undefined;
  let label = cleanLabel(fallback.label);
  if (masterId) {
    const master = await discogs<{ year?: number; main_release?: number }>(`/masters/${masterId}`);
    if (master?.year) year = master.year;
    if (master?.main_release && !pressingComplete) {
      const main = await discogs<{ labels?: { name: string }[] }>(`/releases/${master.main_release}`);
      label = cleanLabel(main?.labels?.[0]?.name) ?? label;
    }
  }
  return { year, label };
}

// deno-lint-ignore no-explicit-any
async function fromDiscogsRelease(id: string): Promise<Candidate | null> {
  // deno-lint-ignore no-explicit-any
  const rel = await discogs<any>(`/releases/${encodeURIComponent(id)}`);
  if (!rel) return null;
  const orig = await original(rel.master_id, { year: rel.year, label: rel.labels?.[0]?.name });
  return {
    source: 'discogs',
    match: { artist: rel.artists?.[0]?.name ?? '', title: rel.title, year: rel.year },
    fields: {
      year: orig.year,
      label: orig.label,
      genre: rel.genres?.[0] || undefined,
      album_art_url: validImage(rel.images?.[0]?.uri) ? rel.images[0].uri : undefined,
    },
  };
}

// deno-lint-ignore no-explicit-any
function splitTitle(raw: any): { artist: string; title: string } {
  const t: string = raw.title ?? '';
  const i = t.indexOf(' - ');
  return i === -1 ? { artist: '', title: t } : { artist: t.slice(0, i), title: t.slice(i + 3) };
}

async function searchDiscogs(rec: Rec): Promise<{ exact?: Candidate; close?: Candidate }> {
  const q = new URLSearchParams({ type: 'release', artist: rec.artist, release_title: rec.album, per_page: '25' });
  // deno-lint-ignore no-explicit-any
  let data = await discogs<{ results: any[] }>(`/database/search?${q}&format=Vinyl`);
  if (!data?.results?.length) data = await discogs(`/database/search?${q}`);
  // Titles like "Abbey Road (Remastered)" rarely exist as such on Discogs: retry
  // without the bracketed part. Anything found this way can only be a suggestion,
  // because the title doesn't match exactly.
  const bare = rec.album.replace(/\s*[\(\[][^\)\]]*[\)\]]/g, ' ').trim();
  if (!data?.results?.length && bare && bare !== rec.album.trim()) {
    q.set('release_title', bare);
    data = await discogs(`/database/search?${q}&format=Vinyl`);
  }
  // Skip bootlegs ("Unofficial Release"): their labels and years are unreliable.
  const all = data?.results ?? [];
  const official = all.filter((r) => !(r.format ?? []).includes('Unofficial Release'));
  const results = official.length ? official : all;
  // US pressings first, like the app.
  results.sort((a, b) => Number(b.country === 'US') - Number(a.country === 'US'));
  // deno-lint-ignore no-explicit-any
  const toCandidate = async (r: any): Promise<Candidate> => {
    const { artist, title } = splitTitle(r);
    // Search results list every company on the release (publishers, pressing
    // plants…) under `label`, in no useful order — so read the pressing's own
    // `labels` (see original() for when the original release is used instead).
    // deno-lint-ignore no-explicit-any
    const rel = await discogs<any>(`/releases/${r.id}`);
    const orig = await original(r.master_id, {
      year: rel?.year || (r.year ? parseInt(r.year, 10) : undefined),
      label: rel?.labels?.[0]?.name,
    });
    return {
      source: 'discogs',
      match: { artist, title, year: r.year ? parseInt(r.year, 10) : undefined },
      fields: {
        year: orig.year,
        label: orig.label,
        genre: r.genre?.[0] || rel?.genres?.[0] || undefined,
        album_art_url: validImage(r.cover_image) ? r.cover_image : undefined,
        discogs_id: String(r.id),
      },
    };
  };
  const exact = results.find((r) => {
    const { artist, title } = splitTitle(r);
    return norm(title) === norm(rec.album) && norm(artist) === norm(rec.artist);
  });
  if (exact) return { exact: await toCandidate(exact) };
  const close = results.find((r) => {
    const { artist, title } = splitTitle(r);
    return similar(title, rec.album) && similar(artist, rec.artist);
  });
  if (close) return { close: await toCandidate(close) };

  // Keyword fallback: the artist/title fields above are strict, so classical
  // records (credited "Brahms, The Juilliard String Quartet, Leon Fleisher"),
  // split credits, or slightly different titles find nothing. A plain keyword
  // search does; anything found this way is only ever a SUGGESTION. The year
  // and label already on the record pick the best of several pressings.
  if (results.length) return {};
  const kw = new URLSearchParams({ type: 'release', q: `${rec.artist} ${rec.album}`, per_page: '25' });
  // deno-lint-ignore no-explicit-any
  const kdata = await discogs<{ results: any[] }>(`/database/search?${kw}`);
  const fits = (kdata?.results ?? []).filter((r) => {
    if ((r.format ?? []).includes('Unofficial Release')) return false;
    const { artist, title } = splitTitle(r);
    return similar(title, rec.album) && similar(artist, rec.artist);
  });
  // deno-lint-ignore no-explicit-any
  const hint = (r: any) =>
    (rec.year && parseInt(r.year, 10) === rec.year ? 4 : 0) +
    (rec.label && (r.label ?? []).some((l: string) => norm(l) === norm(rec.label!)) ? 2 : 0) +
    ((r.format ?? []).includes('Vinyl') ? 1 : 0) +
    (r.country === 'US' ? 1 : 0);
  fits.sort((a, b) => hint(b) - hint(a));
  return fits[0] ? { close: await toCandidate(fits[0]) } : {};
}

async function searchMusicBrainz(rec: Pick<Rec, 'artist' | 'album'>, opts = { cover: true }): Promise<Candidate | null> {
  const q = `releasegroup:"${rec.album.replace(/"/g, ' ')}" AND artist:"${rec.artist.replace(/"/g, ' ')}"`;
  // deno-lint-ignore no-explicit-any
  const data = await musicbrainz<{ 'release-groups'?: any[] }>(`/release-group?query=${encodeURIComponent(q)}&limit=10`);
  const groups = data?.['release-groups'] ?? [];
  const exact = groups.find((g) => {
    const artist = (g['artist-credit'] ?? []).map((c: { name: string; joinphrase?: string }) => c.name + (c.joinphrase ?? '')).join('');
    return norm(g.title) === norm(rec.album) && norm(artist) === norm(rec.artist);
  });
  if (!exact) return null;
  let cover: string | undefined;
  if (opts.cover) try {
    const caa = await fetch(`https://coverartarchive.org/release-group/${exact.id}`, { signal: AbortSignal.timeout(10_000) });
    if (caa.ok) {
      const j = await caa.json();
      if (j?.images?.some((i: { front?: boolean }) => i.front)) cover = `https://coverartarchive.org/release-group/${exact.id}/front-500`;
    }
  } catch { /* no cover */ }
  const year = exact['first-release-date'] ? parseInt(exact['first-release-date'].slice(0, 4), 10) : undefined;
  return {
    source: 'musicbrainz',
    match: { artist: rec.artist, title: exact.title, year },
    fields: { year: Number.isFinite(year) ? year : undefined, album_art_url: cover, musicbrainz_id: exact.id },
  };
}

async function enrich(rec: Rec): Promise<{ status: string; source?: string; filled?: string[]; suggestion?: unknown }> {
  let confident: Candidate | null = null;
  let close: Candidate | undefined;

  if (rec.discogs_id) confident = await fromDiscogsRelease(rec.discogs_id);
  if (!confident) {
    const found = await searchDiscogs(rec);
    confident = found.exact ?? null;
    close = found.close;
  }
  // MusicBrainz for a confident year/cover when Discogs wasn't confident,
  // or when the confident Discogs match still left the year or cover empty.
  const afterDiscogs = confident ? onlyMissing(rec, confident.fields) : {};
  const stillNeedsYear = !rec.year && !afterDiscogs.year;
  const stillNeedsCover = !isHttps(rec.album_art_url) && !afterDiscogs.album_art_url;
  if (!confident || stillNeedsYear || stillNeedsCover) {
    const mb = await searchMusicBrainz(rec);
    if (mb && !confident) confident = mb;
    else if (mb && confident) {
      confident = { ...confident, fields: { ...mb.fields, ...Object.fromEntries(Object.entries(confident.fields).filter(([, v]) => v != null)) } };
    }
  }

  // Last resort for the cover only: Apple's official art for a sure match
  // (same artist, same title). Never a suggestion: no match → no cover.
  const coverYet = confident ? onlyMissing(rec, confident.fields).album_art_url : undefined;
  if (!isHttps(rec.album_art_url) && !coverYet) {
    try {
      const { art } = await findAppleAlbum(rec.artist, rec.album);
      if (art) {
        confident = confident
          ? { ...confident, fields: { ...confident.fields, album_art_url: art } }
          : { source: 'apple', match: { artist: rec.artist, title: rec.album }, fields: { album_art_url: art } };
      }
    } catch { /* Apple unavailable: try again next time the record is checked */ }
  }

  if (confident) {
    const fields = onlyMissing(rec, confident.fields);
    if (Object.keys(fields).length) {
      const { error } = await admin.from('records').update(fields).eq('id', rec.id);
      if (error) throw new Error(error.message);
    }
    // Apple filled only the cover: a close Discogs match for the other
    // details still goes to the owner as a suggestion.
    if (confident.source === 'apple' && close) {
      const rest = onlyMissing(rec, close.fields);
      delete rest.album_art_url;
      if (hasDetail(rest)) return { status: 'suggested', source: close.source, filled: Object.keys(fields), suggestion: { fields: rest, match: close.match } };
    }
    if (Object.keys(fields).length) {
      return { status: 'filled', source: confident.source, filled: Object.keys(fields) };
    }
    if (!close) return { status: 'no_match', source: confident.source, filled: [] };
  }
  if (close) {
    const fields = onlyMissing(rec, close.fields);
    if (hasDetail(fields)) return { status: 'suggested', source: close.source, suggestion: { fields, match: close.match } };
  }
  return { status: 'no_match' };
}

// ── Tracklists ─────────────────────────────────────────────────────────────────
interface Track { position: string; title: string; duration?: string }
interface TrackRec { id: string; artist: string; album: string; discogs_id: string | null; musicbrainz_id: string | null; tracklist_tries: number }

async function discogsTracklist(id: string): Promise<Track[]> {
  // deno-lint-ignore no-explicit-any
  const rel = await discogs<any>(`/releases/${encodeURIComponent(id)}`);
  // Side headings ("Side A") have type_ "heading"; keep real tracks only.
  return (rel?.tracklist ?? [])
    .filter((t: { type_?: string }) => !t.type_ || t.type_ === 'track')
    .map((t: { position?: string; title: string; duration?: string }, i: number) => ({
      position: t.position || String(i + 1),
      title: t.title,
      ...(t.duration ? { duration: t.duration } : {}),
    }));
}

const formatLength = (ms?: number | null) => {
  if (!ms) return undefined;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Same choice as the app: an official release, preferring vinyl with A1-style numbers. */
async function musicbrainzTracklist(groupId: string): Promise<Track[]> {
  // deno-lint-ignore no-explicit-any
  const data = await musicbrainz<{ releases?: any[] }>(
    `/release?release-group=${encodeURIComponent(groupId)}&status=official&inc=recordings+media&limit=10`
  );
  // deno-lint-ignore no-explicit-any
  type R = any;
  const releases: R[] = (data?.releases ?? []).filter((r: R) => r.media?.some((m: R) => m.tracks?.length));
  const isVinyl = (r: R) => (r.media ?? []).some((m: R) => /vinyl/i.test(m.format ?? ''));
  const sideNumbered = (r: R) => (r.media ?? []).every((m: R) => (m.tracks ?? []).every((t: R) => /^[A-Z]\d+$/i.test(t.number ?? '')));
  const release = releases.find((r) => isVinyl(r) && sideNumbered(r)) ?? releases.find(isVinyl) ?? releases[0];
  if (!release) return [];
  const useNumbers = sideNumbered(release);
  const tracks: Track[] = [];
  for (const m of release.media ?? []) {
    for (const t of m.tracks ?? []) {
      const duration = formatLength(t.length);
      tracks.push({
        position: useNumbers ? String(t.number).toUpperCase() : String(tracks.length + 1),
        title: t.title,
        ...(duration ? { duration } : {}),
      });
    }
  }
  return tracks;
}

async function fillTracklist(rec: TrackRec): Promise<{ tracklist: Track[]; musicbrainz_id?: string }> {
  if (rec.discogs_id) {
    const tracks = await discogsTracklist(rec.discogs_id);
    if (tracks.length) return { tracklist: tracks };
  }
  let mbid = rec.musicbrainz_id ?? undefined;
  let found: string | undefined;
  if (!mbid) {
    const mb = await searchMusicBrainz(rec, { cover: false });
    mbid = found = mb?.fields.musicbrainz_id ?? undefined;
  }
  if (!mbid) return { tracklist: [] };
  return { tracklist: await musicbrainzTracklist(mbid), ...(found ? { musicbrainz_id: found } : {}) };
}

async function tracklistPass(onlyUser?: string): Promise<Record<string, number>> {
  let query = admin
    .from('records')
    .select('id, artist, album, discogs_id, musicbrainz_id, tracklist_tries')
    .is('tracklist', null)
    .lt('tracklist_tries', MAX_TRIES);
  if (onlyUser) query = query.eq('user_id', onlyUser);
  const { data, error } = await query.order('tracklist_tries').order('created_at').limit(TRACK_BATCH);
  if (error) return { tracklist_error: 1 };
  const out: Record<string, number> = {};
  for (const rec of (data ?? []) as TrackRec[]) {
    try {
      const { tracklist, musicbrainz_id } = await fillTracklist(rec);
      const update: Record<string, unknown> = { tracklist };
      if (musicbrainz_id) update.musicbrainz_id = musicbrainz_id;
      // Only if still unset (the app may have saved one meanwhile).
      await admin.from('records').update(update).eq('id', rec.id).is('tracklist', null);
      const k = tracklist.length ? 'tracklist_found' : 'tracklist_none';
      out[k] = (out[k] ?? 0) + 1;
    } catch (e) {
      if (e instanceof RateLimited) { out.rate_limited = 1; break; }
      await admin.from('records').update({ tracklist_tries: rec.tracklist_tries + 1 }).eq('id', rec.id);
      out.tracklist_error = (out.tracklist_error ?? 0) + 1;
    }
  }
  return out;
}

Deno.serve(async (req) => {
  const candidate = req.headers.get('x-sync-secret') ?? '';
  const { data: ok } = candidate ? await admin.rpc('cover_sync_secret_matches', { candidate }) : { data: false };
  if (!ok) return json({ error: 'Forbidden' }, 403);

  let onlyUser: string | undefined;
  try {
    const body = await req.json();
    if (typeof body?.user_id === 'string') onlyUser = body.user_id;
  } catch { /* no body */ }

  const { data: token } = await admin.rpc('get_discogs_token');
  discogsToken = (token as string) ?? '';

  // Already handled (or given up on) records.
  const { data: seen } = await admin.from('record_enrichment').select('record_id, status, tries');
  const skip = new Set((seen ?? []).filter((s) => s.status !== 'error' || s.tries >= MAX_TRIES).map((s) => s.record_id));
  const tries = new Map((seen ?? []).map((s) => [s.record_id, s.tries as number]));

  let query = admin
    .from('records')
    .select('id, user_id, artist, album, year, label, genre, album_art_url, discogs_id, musicbrainz_id')
    .or('year.is.null,label.is.null,label.eq."",genre.is.null,genre.eq."",album_art_url.is.null,album_art_url.not.like."https://*"');
  if (onlyUser) query = query.eq('user_id', onlyUser);
  const { data: rows, error } = await query.order('created_at').limit(skip.size + 50);
  if (error) return json({ error: error.message }, 500);
  const todo = (rows as Rec[]).filter((r) => !skip.has(r.id)).slice(0, BATCH);

  const results: Record<string, number> = {};
  for (const rec of todo) {
    let outcome: Awaited<ReturnType<typeof enrich>>;
    try {
      outcome = await enrich(rec);
    } catch (e) {
      if (e instanceof RateLimited) { results.rate_limited = 1; break; } // try this record again next run
      outcome = { status: 'error' };
      await admin.from('record_enrichment').upsert({
        record_id: rec.id, status: 'error', tries: (tries.get(rec.id) ?? 0) + 1,
        last_error: (e instanceof Error ? e.message : String(e)).slice(0, 500), checked_at: new Date().toISOString(),
      });
      results.error = (results.error ?? 0) + 1;
      continue;
    }
    await admin.from('record_enrichment').upsert({
      record_id: rec.id,
      status: outcome.status,
      source: outcome.source ?? null,
      filled: outcome.filled ?? null,
      suggestion: outcome.suggestion ?? null,
      tries: (tries.get(rec.id) ?? 0) + 1,
      last_error: null,
      checked_at: new Date().toISOString(),
    });
    results[outcome.status] = (results[outcome.status] ?? 0) + 1;
  }
  const tracks = results.rate_limited ? {} : await tracklistPass(onlyUser);
  return json({ checked: todo.length, ...results, ...tracks });
});
