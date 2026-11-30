/**
 * "Where to buy" links for every album (wish list or not, since Nov 2026), in this order: Easy Street,
 * Amazon, Discogs (Walmart was removed at the owner's request). Plain links,
 * no APIs, no affiliate tags (owner's choice, Nov 2026).
 *
 * - Easy Street Records (Seattle; the family's favourite record store, so it
 *   comes first): its site search filtered to vinyl, with the same
 *   parameters the store's own filter uses:
 *   /Search?terms=<artist album>&availability=purchase&condition=any&formats=Vinyl
 * - Amazon: search in the CDs & Vinyl department (i=popular) with "vinyl"
 *   added. An exact product link would need Amazon's product API, which
 *   requires an Associates account with recent sales — not practical.
 * - Discogs: the marketplace page for the exact linked pressing
 *   (/sell/release/<discogs_id>), else a vinyl search.
 */
import type { VinylRecord } from '../types';

export interface BuyLink {
  store: 'Easy Street' | 'Amazon' | 'Discogs';
  url: string;
}

const enc = encodeURIComponent;

export function buyLinks(record: Pick<VinylRecord, 'artist' | 'album' | 'discogs_id'>): BuyLink[] {
  const q = `${record.artist} ${record.album}`.replace(/\s+/g, ' ').trim();
  const discogsId = record.discogs_id && /^\d+$/.test(record.discogs_id) ? record.discogs_id : null;
  return [
    { store: 'Easy Street', url: `https://easystreetonline.com/Search?terms=${enc(q)}&availability=purchase&condition=any&formats=Vinyl` },
    { store: 'Amazon', url: `https://www.amazon.com/s?k=${enc(`${q} vinyl`)}&i=popular` },
    {
      store: 'Discogs',
      url: discogsId
        ? `https://www.discogs.com/sell/release/${discogsId}`
        : `https://www.discogs.com/search/?q=${enc(q)}&type=release&format_exact=Vinyl`,
    },
  ];
}
