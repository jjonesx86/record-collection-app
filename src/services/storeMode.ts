/**
 * Store mode helpers (Nov 2026): what a scanned record means for you, the
 * Spotify "listen" link, and the family shopping list.
 */
import type { DiscogsResult, VinylRecord } from '../types';
import type { FamilyEvent } from './supabase';

/**
 * Same rule as the database's norm_music() (who_has, family_events): lower
 * case, no leading "The", letters and digits only. Also folds accents, so
 * "Beyoncé" matches "Beyonce".
 */
export function normMusic(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\s*the\s+/, '')
    .replace(/[^a-z0-9]+/g, '');
}

export const matchKey = (artist: string, album: string) => `${normMusic(artist)}|${normMusic(album)}`;

export interface OwnMatch {
  /** Your copy in the collection (if any). */
  owned?: VinylRecord;
  /** True when your copy is the very same Discogs release. */
  samePressing: boolean;
  /** The album on your wish list (if any). */
  wished?: VinylRecord;
}

/** Your own records that match a scanned album (any pressing). */
export function matchOwn(records: VinylRecord[], result: Pick<DiscogsResult, 'artist' | 'title' | 'discogs_id'>): OwnMatch {
  const key = matchKey(result.artist, result.title);
  const mine = records.filter((r) => matchKey(r.artist, r.album) === key);
  const owned = mine.filter((r) => !r.is_wishlist);
  const exact = result.discogs_id ? owned.find((r) => r.discogs_id === String(result.discogs_id)) : undefined;
  return {
    owned: exact ?? owned[0],
    samePressing: !!exact,
    wished: mine.find((r) => r.is_wishlist),
  };
}

/**
 * Spotify search for the album. Opens the Spotify app on phones that have it,
 * the web player otherwise. No API or keys needed.
 */
export function spotifyUrl(artist: string, album: string): string {
  return `https://open.spotify.com/search/${encodeURIComponent(`${artist} ${album}`.replace(/\s+/g, ' ').trim())}`;
}

// ── Shopping list ───────────────────────────────────────────────────────────

export interface Wanter {
  user_id: string;
  collection_name: string;
  slug: string | null;
  record_id: string;
}

export interface ShoppingItem {
  key: string;
  artist: string;
  album: string;
  cover: string | null;
  /** Who has it on their wish list; you first. */
  wanters: Wanter[];
}

export interface ShoppingSection {
  letter: string;
  items: ShoppingItem[];
}

/** How record stores file artists: "The Beatles" under B, case ignored. */
export function binSortKey(artist: string): string {
  return artist.trim().replace(/^the\s+/i, '').toLowerCase();
}

function binLetter(artist: string): string {
  const c = binSortKey(artist).normalize('NFD').charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
}

/**
 * Everyone's wish lists (shared collections plus yours) as one list, one row
 * per album with everyone who wants it, sorted and lettered like the bins.
 */
export function shoppingList(events: FamilyEvent[], myId: string | null): ShoppingItem[] {
  const byKey = new Map<string, ShoppingItem>();
  for (const e of events) {
    if (!e.is_wishlist) continue;
    const key = e.match_key || matchKey(e.artist, e.album);
    let item = byKey.get(key);
    if (!item) {
      // Discogs tells same-named artists apart with " (3)"; not useful on a list.
      item = { key, artist: e.artist.replace(/\s+\(\d+\)$/, ''), album: e.album, cover: e.album_art_url, wanters: [] };
      byKey.set(key, item);
    }
    if (!item.cover && e.album_art_url) item.cover = e.album_art_url;
    if (!item.wanters.some((w) => w.user_id === e.user_id)) {
      item.wanters.push({ user_id: e.user_id, collection_name: e.collection_name, slug: e.slug, record_id: e.record_id });
    }
  }
  const items = [...byKey.values()];
  for (const it of items) {
    it.wanters.sort((a, b) => Number(b.user_id === myId) - Number(a.user_id === myId) || a.collection_name.localeCompare(b.collection_name));
  }
  return items.sort((a, b) =>
    binSortKey(a.artist).localeCompare(binSortKey(b.artist)) || a.album.toLowerCase().localeCompare(b.album.toLowerCase()));
}

export function sectionsByLetter(items: ShoppingItem[]): ShoppingSection[] {
  const out: ShoppingSection[] = [];
  for (const it of items) {
    const letter = binLetter(it.artist);
    const last = out[out.length - 1];
    if (last && last.letter === letter) last.items.push(it);
    else out.push({ letter, items: [it] });
  }
  // "#" (numbers, symbols) sorts first in localeCompare already; keep as is.
  return out;
}
