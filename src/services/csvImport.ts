import Papa from 'papaparse';
import { VinylRecord } from '../types';

type CsvRow = Record<string, string | undefined>;

/** Value of the first matching column, case-insensitive ("Wish List", "wishlist"…). */
function col(row: CsvRow, ...names: string[]): string {
  const wanted = names.map((n) => n.toLowerCase().replace(/[^a-z]/g, ''));
  for (const key of Object.keys(row)) {
    if (wanted.includes(key.toLowerCase().replace(/[^a-z]/g, ''))) return (row[key] ?? '').trim();
  }
  return '';
}
const yes = (v: string) => /^(y|yes|true|1|x|✓)$/i.test(v);

/** Most new albums one import may add (owner's choice, Dec 2026). */
export const MAX_IMPORT = 500;

export interface ImportPreview {
  records: Omit<VinylRecord, 'id' | 'created_at' | 'updated_at'>[];
  total: number;
  errors: string[];
}

export function parseCsv(csvText: string): ImportPreview {
  const errors: string[] = [];

  const result = Papa.parse<CsvRow>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
  });

  if (result.errors.length > 0) {
    errors.push(...result.errors.map((e) => `Row ${e.row}: ${e.message}`));
  }

  const records: Omit<VinylRecord, 'id' | 'created_at' | 'updated_at'>[] = [];

  let skippedRows = 0;
  for (const row of result.data) {
    const artist = col(row, 'Artist');
    const album = col(row, 'Album');

    if (!artist || !album) { skippedRows++; continue; }

    // Optional columns, as written by Export to CSV (a full round trip).
    const year = parseInt(col(row, 'Year'), 10);
    const cover = col(row, 'Cover URL', 'Album Art URL');
    const discogs = col(row, 'Discogs ID');
    // Cut to the database's limits, so one odd cell can't fail the import.
    records.push({
      artist: artist.slice(0, 300),
      album: album.slice(0, 300),
      genre: col(row, 'Genre').slice(0, 100) || undefined,
      year: year > 1800 && year < 2200 ? year : undefined,
      label: col(row, 'Label').slice(0, 200) || undefined,
      is_wishlist: yes(col(row, 'Wish List', 'Wishlist')),
      discogs_id: /^\d+$/.test(discogs) ? discogs : undefined,
      album_art_url: cover.startsWith('https://') ? cover : undefined,
    });
  }

  if (skippedRows > 0) {
    errors.push(`${skippedRows} row${skippedRows !== 1 ? 's' : ''} skipped (missing Artist or Album).`);
  }

  return { records, total: records.length, errors };
}
