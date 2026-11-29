/**
 * Explore's Family Leaderboard and milestone posts, computed from
 * family_events (every album in shared collections plus your own).
 * Everything here resets or measures effort, so smaller collections can win:
 *  - Top collector: albums added to a collection this calendar month
 *  - Hot streak: consecutive weeks (Mon–Sun) with at least one album added
 *  - Wish-list wins: wish-list albums moved into the collection this year
 * Milestones: collection size reaching 10/25/50/100/250/500, and "also owns"
 * when someone adds an album another family member already had.
 * Pure functions: no React, no network.
 */
import type { FamilyEvent } from './supabase';

export interface Person {
  userId: string;
  name: string;
  slug: string | null;
  avatar: string | null;
}

export interface Ranked extends Person {
  value: number;
}

export interface Leaderboard {
  monthLabel: string;
  topCollector: Ranked[];
  streaks: Ranked[];
  wishWins: Ranked[];
}

export type Milestone =
  | { kind: 'count'; key: string; at: string; person: Person; count: number }
  | { kind: 'shared'; key: string; at: string; person: Person; firstOwner: string; album: string; artist: string; recordId: string; cover: string | null };

export const MILESTONES = [10, 25, 50, 100, 250, 500];

const personOf = (e: FamilyEvent): Person => ({ userId: e.user_id, name: e.collection_name, slug: e.slug, avatar: e.profile_image_url });

/** When an album joined the collection: moved from the wish list, else added. */
const joinedAt = (e: FamilyEvent) => (e.is_wishlist ? null : e.moved_from_wishlist_at ?? e.created_at);

function rank(counts: Map<string, number>, people: Map<string, Person>): Ranked[] {
  return [...counts.entries()]
    .filter(([, v]) => v > 0)
    .map(([id, value]) => ({ ...(people.get(id) as Person), value }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

/** Monday 00:00 (local) of the week containing d. */
function weekStart(d: Date): number {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7; // Mon=0
  x.setDate(x.getDate() - dow);
  return x.getTime();
}
const WEEK = 7 * 86_400_000;

export function computeLeaderboard(events: FamilyEvent[], now = new Date()): Leaderboard {
  const people = new Map<string, Person>();
  for (const e of events) if (!people.has(e.user_id)) people.set(e.user_id, personOf(e));

  const month = new Map<string, number>();
  const wins = new Map<string, number>();
  const weeks = new Map<string, Set<number>>();
  for (const e of events) {
    const joined = joinedAt(e);
    if (joined) {
      const d = new Date(joined);
      if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) {
        month.set(e.user_id, (month.get(e.user_id) ?? 0) + 1);
      }
    }
    if (e.moved_from_wishlist_at && new Date(e.moved_from_wishlist_at).getFullYear() === now.getFullYear()) {
      wins.set(e.user_id, (wins.get(e.user_id) ?? 0) + 1);
    }
    // Any addition (collection or wish list) keeps a streak going.
    const set = weeks.get(e.user_id) ?? new Set<number>();
    set.add(weekStart(new Date(e.created_at)));
    if (e.moved_from_wishlist_at) set.add(weekStart(new Date(e.moved_from_wishlist_at)));
    weeks.set(e.user_id, set);
  }

  // Current streak: count back from this week; a streak is still alive if the
  // last addition was last week (there's still time to add one this week).
  const streak = new Map<string, number>();
  const thisWeek = weekStart(now);
  for (const [id, set] of weeks) {
    let w = set.has(thisWeek) ? thisWeek : thisWeek - WEEK;
    let n = 0;
    while (set.has(w)) { n++; w -= WEEK; }
    streak.set(id, n);
  }

  return {
    monthLabel: now.toLocaleString('en-US', { month: 'long' }),
    topCollector: rank(month, people),
    streaks: rank(streak, people),
    wishWins: rank(wins, people),
  };
}

export function computeMilestones(events: FamilyEvent[]): Milestone[] {
  const out: Milestone[] = [];

  // Collection size milestones, by the order albums joined each collection.
  const byUser = new Map<string, FamilyEvent[]>();
  for (const e of events) if (joinedAt(e)) (byUser.get(e.user_id) ?? byUser.set(e.user_id, []).get(e.user_id)!).push(e);
  for (const list of byUser.values()) {
    list.sort((a, b) => joinedAt(a)!.localeCompare(joinedAt(b)!));
    // A CSV import can pass several milestones at once: keep the highest per day.
    const perDay = new Map<string, Milestone>();
    list.forEach((e, i) => {
      const n = i + 1;
      if (!MILESTONES.includes(n)) return;
      const at = joinedAt(e)!;
      const day = new Date(at).toDateString();
      perDay.set(day, { kind: 'count', key: `count-${e.user_id}-${n}`, at, person: personOf(e), count: n });
    });
    out.push(...perDay.values());
  }

  // "Also owns": someone adds an album another family member already owned.
  const firstOwner = new Map<string, FamilyEvent>();
  const owned = events.filter((e) => joinedAt(e)).sort((a, b) => joinedAt(a)!.localeCompare(joinedAt(b)!));
  for (const e of owned) {
    const first = firstOwner.get(e.match_key);
    if (!first) { firstOwner.set(e.match_key, e); continue; }
    if (first.user_id === e.user_id) continue;
    out.push({
      kind: 'shared', key: `shared-${e.record_id}`, at: joinedAt(e)!, person: personOf(e),
      firstOwner: first.collection_name, album: e.album, artist: e.artist, recordId: e.record_id, cover: e.album_art_url,
    });
  }

  return out.sort((a, b) => b.at.localeCompare(a.at));
}
