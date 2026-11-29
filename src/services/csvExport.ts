/**
 * "Export to CSV" (Settings → Collection Data): a full backup of your albums
 * that the importer (csvImport.ts) reads back — a round trip. Tracklists
 * aren't included; they're looked up again automatically after an import.
 */
import Papa from 'papaparse';
import type { VinylRecord } from '../types';

export const EXPORT_COLUMNS = ['Artist', 'Album', 'Genre', 'Year', 'Label', 'Wish List', 'Discogs ID', 'Cover URL', 'Added'] as const;

export function buildCollectionCsv(records: VinylRecord[]): string {
  const rows = [...records]
    // Collection first, then wish list; each by artist, then album.
    .sort((a, b) =>
      Number(!!a.is_wishlist) - Number(!!b.is_wishlist) ||
      a.artist.localeCompare(b.artist) || a.album.localeCompare(b.album))
    .map((r) => ({
      Artist: r.artist,
      Album: r.album,
      Genre: r.genre ?? '',
      Year: r.year ?? '',
      Label: r.label ?? '',
      'Wish List': r.is_wishlist ? 'Yes' : '',
      'Discogs ID': r.discogs_id ?? '',
      'Cover URL': r.album_art_url?.startsWith('https://') ? r.album_art_url : '',
      Added: r.created_at ? r.created_at.slice(0, 10) : '',
    }));
  // A byte-order mark so Excel opens accents (Beyoncé) correctly.
  return '﻿' + Papa.unparse({ fields: [...EXPORT_COLUMNS], data: rows });
}

/** "vinyly-jones-family-collection-2026-11-29.csv" */
export function exportFileName(collectionName: string, now = new Date()): string {
  const slug = collectionName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'collection';
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `vinyly-${slug}-${d}.csv`;
}
