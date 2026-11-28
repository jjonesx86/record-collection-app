import { VinylRecord } from '../types';

export interface CountRow {
  label: string;
  count: number;
}

export interface Fact {
  label: string;
  value: string;
  detail?: string;
}

export interface CollectionStats {
  albums: number;
  artists: number;
  genres: number;
  labels: number;
  wishlist: number;
  byGenre: CountRow[];
  byDecade: CountRow[];
  /** Albums in the collection with no release year (not shown in byDecade). */
  missingYear: number;
  topArtists: CountRow[];
  topLabels: CountRow[];
  facts: Fact[];
}

const MAX_GENRES = 8;
const MAX_ARTISTS = 8;
const MAX_LABELS = 6;

function countBy(items: string[]): CountRow[] {
  const map = new Map<string, { label: string; count: number }>();
  for (const raw of items) {
    const label = raw.trim();
    if (!label) continue;
    const key = label.toLowerCase();
    const row = map.get(key);
    if (row) row.count++;
    else map.set(key, { label, count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Keep the top `max` rows and fold the rest into a single "Other" row. */
function foldOther(rows: CountRow[], max: number, noun: string): CountRow[] {
  if (rows.length <= max) return rows;
  const rest = rows.slice(max - 1);
  const other = rest.reduce((sum, r) => sum + r.count, 0);
  return [...rows.slice(0, max - 1), { label: `Other (${rest.length} ${noun})`, count: other }];
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export function computeStats(all: VinylRecord[], now: Date = new Date()): CollectionStats {
  const owned = all.filter((r) => !r.is_wishlist);
  const wishlist = all.length - owned.length;

  const artistRows = countBy(owned.map((r) => r.artist));
  const labelRows = countBy(owned.map((r) => r.label ?? ''));
  const genreRows = countBy(owned.map((r) => r.genre?.trim() || 'Unknown'));
  const knownGenres = genreRows.filter((r) => r.label !== 'Unknown').length;

  const withYear = owned.filter((r) => typeof r.year === 'number' && r.year > 1800 && r.year <= now.getFullYear() + 1);
  const decadeMap = new Map<number, number>();
  for (const r of withYear) {
    const decade = Math.floor((r.year as number) / 10) * 10;
    decadeMap.set(decade, (decadeMap.get(decade) ?? 0) + 1);
  }
  const byDecade = [...decadeMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([decade, count]) => ({ label: `${decade}s`, count }));

  const facts: Fact[] = [];
  if (withYear.length) {
    const sorted = [...withYear].sort((a, b) => (a.year as number) - (b.year as number));
    const oldest = sorted[0];
    const newest = sorted[sorted.length - 1];
    facts.push({ label: 'Oldest release', value: String(oldest.year), detail: `${oldest.album} — ${oldest.artist}` });
    facts.push({ label: 'Newest release', value: String(newest.year), detail: `${newest.album} — ${newest.artist}` });
    const avg = Math.round(withYear.reduce((s, r) => s + (r.year as number), 0) / withYear.length);
    facts.push({ label: 'Average release year', value: String(avg) });
    if (byDecade.length) {
      const top = [...byDecade].sort((a, b) => b.count - a.count)[0];
      facts.push({ label: 'Favorite decade', value: top.label, detail: plural(top.count, 'album') });
    }
  }
  if (artistRows.length && artistRows[0].count > 1) {
    facts.push({ label: 'Most collected artist', value: artistRows[0].label, detail: plural(artistRows[0].count, 'album') });
  }
  const oneAlbum = artistRows.filter((r) => r.count === 1).length;
  if (artistRows.length) {
    facts.push({ label: 'Artists with just one album', value: `${oneAlbum.toLocaleString()} of ${artistRows.length.toLocaleString()}` });
  }
  const selfTitled = owned.filter((r) => r.album.trim().toLowerCase() === r.artist.trim().toLowerCase()).length;
  if (selfTitled) facts.push({ label: 'Self-titled albums', value: selfTitled.toLocaleString() });
  if (owned.length) {
    const withArt = owned.filter((r) => !!r.album_art_url).length;
    facts.push({ label: 'Albums with cover art', value: `${Math.round((withArt / owned.length) * 100)}%`, detail: `${withArt.toLocaleString()} of ${owned.length.toLocaleString()}` });
    const longest = owned.reduce((a, b) => (b.album.length > a.album.length ? b : a));
    facts.push({ label: 'Longest album title', value: `${longest.album.length} characters`, detail: `${longest.album} — ${longest.artist}` });
  }
  const added = owned.map((r) => (r.created_at ? new Date(r.created_at) : null)).filter((d): d is Date => !!d && !isNaN(d.getTime()));
  if (added.length) {
    const first = new Date(Math.min(...added.map((d) => d.getTime())));
    facts.push({ label: 'First album added', value: first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) });
    const monthAgo = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    const recent = added.filter((d) => d.getTime() >= monthAgo).length;
    facts.push({ label: 'Added in the last 30 days', value: recent.toLocaleString() });
  }

  return {
    albums: owned.length,
    artists: artistRows.length,
    genres: knownGenres,
    labels: labelRows.length,
    wishlist,
    byGenre: foldOther(genreRows, MAX_GENRES, 'genres'),
    byDecade,
    missingYear: owned.length - withYear.length,
    topArtists: artistRows.filter((r) => r.count > 1).slice(0, MAX_ARTISTS),
    topLabels: labelRows.slice(0, MAX_LABELS),
    facts,
  };
}
