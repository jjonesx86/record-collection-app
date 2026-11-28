/**
 * "Where to buy" links for wish-list albums, in this order: Amazon, Walmart,
 * Discogs. Plain links, no APIs, no affiliate tags (owner's choice, Nov 2026).
 *
 * - Amazon: search in the CDs & Vinyl department (i=popular) with "vinyl"
 *   added. An exact product link would need Amazon's product API, which
 *   requires an Associates account with recent sales — not practical.
 * - Walmart: site search with "vinyl" added.
 * - Discogs: the marketplace page for the exact linked pressing
 *   (/sell/release/<discogs_id>), else a vinyl search.
 */
import type { VinylRecord } from '../types';

export interface BuyLink {
  store: 'Amazon' | 'Walmart' | 'Discogs';
  url: string;
}

const enc = encodeURIComponent;

export function buyLinks(record: Pick<VinylRecord, 'artist' | 'album' | 'discogs_id'>): BuyLink[] {
  const q = `${record.artist} ${record.album}`.replace(/\s+/g, ' ').trim();
  const discogsId = record.discogs_id && /^\d+$/.test(record.discogs_id) ? record.discogs_id : null;
  return [
    { store: 'Amazon', url: `https://www.amazon.com/s?k=${enc(`${q} vinyl`)}&i=popular` },
    { store: 'Walmart', url: `https://www.walmart.com/search?q=${enc(`${q} vinyl`)}` },
    {
      store: 'Discogs',
      url: discogsId
        ? `https://www.discogs.com/sell/release/${discogsId}`
        : `https://www.discogs.com/search/?q=${enc(q)}&type=release&format_exact=Vinyl`,
    },
  ];
}
