/**
 * Sorting and filtering for browsing a collection (home screen and the public
 * page). Pure functions — no React, no network.
 */
import { VinylRecord } from '../types';

export type SortKey = 'artist' | 'recent' | 'year';
export type ViewMode = 'grid' | 'list';

export interface BrowseState {
  sort: SortKey;
  genre: string | null;   // null = all genres
  decade: number | null;  // e.g. 1970; null = all decades
}

export const DEFAULT_BROWSE: BrowseState = { sort: 'artist', genre: null, decade: null };

export const SORT_LABELS: Record<SortKey, string> = {
  artist: 'Artist A–Z',
  recent: 'Recently added',
  year: 'Release year',
};

const decadeOf = (year?: number | null) => (year && year > 1800 ? Math.floor(year / 10) * 10 : null);

/** Artist sort ignores a leading "The" (The Beatles under B). */
const sortName = (s: string) => s.trim().replace(/^the\s+/i, '').toLowerCase();

export function applyBrowse(records: VinylRecord[], state: BrowseState): VinylRecord[] {
  const filtered = records.filter(
    (r) =>
      (!state.genre || (r.genre ?? '').toLowerCase() === state.genre.toLowerCase()) &&
      (state.decade == null || decadeOf(r.year) === state.decade)
  );
  const byArtist = (a: VinylRecord, b: VinylRecord) =>
    sortName(a.artist).localeCompare(sortName(b.artist)) || a.album.localeCompare(b.album);
  const sorted = [...filtered];
  if (state.sort === 'artist') sorted.sort(byArtist);
  if (state.sort === 'recent') {
    sorted.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '') || byArtist(a, b));
  }
  if (state.sort === 'year') {
    // Oldest first; albums without a year go last.
    sorted.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || byArtist(a, b));
  }
  return sorted;
}

/** Genres present, most common first (for filter chips). */
export function genreOptions(records: VinylRecord[], max = 10): string[] {
  const counts = new Map<string, { label: string; n: number }>();
  for (const r of records) {
    const g = r.genre?.trim();
    if (!g) continue;
    const key = g.toLowerCase();
    const cur = counts.get(key);
    if (cur) cur.n++;
    else counts.set(key, { label: g, n: 1 });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).slice(0, max).map((c) => c.label);
}

/** Decades present, oldest first. */
export function decadeOptions(records: VinylRecord[]): number[] {
  const set = new Set<number>();
  for (const r of records) {
    const d = decadeOf(r.year);
    if (d) set.add(d);
  }
  return [...set].sort((a, b) => a - b);
}

/** Grid columns for a content width: tiles about 150–190 px wide, 2–6 columns. */
export function gridColumns(width: number): number {
  return Math.max(2, Math.min(6, Math.floor(width / 160)));
}

export type BrowseRow<T> =
  | { type: 'header'; key: string; title: string; count: number; wishlist: boolean }
  | { type: 'row'; key: string; items: T[] }
  | { type: 'item'; key: string; item: T };

/**
 * Flatten sections into rows for one virtualised list: section headers, then
 * either rows of `columns` tiles (grid) or one item per row (list).
 */
export function buildRows<T extends { id: string }>(
  sections: { title: string; data: T[]; wishlist: boolean }[],
  mode: ViewMode,
  columns: number
): BrowseRow<T>[] {
  const rows: BrowseRow<T>[] = [];
  for (const s of sections) {
    if (!s.data.length) continue;
    rows.push({ type: 'header', key: `h-${s.title}`, title: s.title, count: s.data.length, wishlist: s.wishlist });
    if (mode === 'list') {
      for (const item of s.data) rows.push({ type: 'item', key: item.id, item });
    } else {
      for (let i = 0; i < s.data.length; i += columns) {
        rows.push({ type: 'row', key: `${s.title}-${i}`, items: s.data.slice(i, i + columns) });
      }
    }
  }
  return rows;
}
