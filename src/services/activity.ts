/**
 * Explore's "Recently added": group the newest albums into one row per
 * person per day, with collection and wish-list additions in separate rows.
 * Pure functions (no React, no network).
 */
import type { ActivityItem } from './supabase';

export interface ActivityGroup {
  key: string;
  userId: string;
  collectionName: string;
  slug: string | null;
  profileImageUrl: string | null;
  wishlist: boolean;
  newest: string; // ISO timestamp
  items: ActivityItem[];
}

const dayOf = (iso: string) => new Date(iso).toDateString(); // local day

export function groupActivity(items: ActivityItem[]): ActivityGroup[] {
  const groups: ActivityGroup[] = [];
  const index = new Map<string, ActivityGroup>();
  for (const it of items) {
    const k = `${it.user_id}|${it.is_wishlist ? 'w' : 'c'}|${dayOf(it.created_at)}`;
    let g = index.get(k);
    if (!g) {
      g = {
        key: k, userId: it.user_id, collectionName: it.collection_name, slug: it.slug,
        profileImageUrl: it.profile_image_url, wishlist: it.is_wishlist, newest: it.created_at, items: [],
      };
      index.set(k, g);
      groups.push(g);
    }
    g.items.push(it);
  }
  return groups; // items arrive newest first, so groups are too
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", "4 months ago", "1 year ago". */
export function timeAgo(iso: string, now = Date.now()): string {
  const days = Math.floor((now - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 30) { const w = Math.floor(days / 7); return `${w} week${w === 1 ? '' : 's'} ago`; }
  if (days < 365) { const m = Math.max(1, Math.floor(days / 30)); return `${m} month${m === 1 ? '' : 's'} ago`; }
  const y = Math.floor(days / 365);
  return `${y} year${y === 1 ? '' : 's'} ago`;
}

/** "added 3 albums" / "added Rumours" / "wants 2 albums" / "wants Rumours". */
export function groupVerb(g: ActivityGroup): { verb: string; what: string } {
  const verb = g.wishlist ? 'wants' : 'added';
  if (g.items.length === 1) return { verb, what: g.items[0].album };
  return { verb, what: `${g.items.length} albums` };
}
