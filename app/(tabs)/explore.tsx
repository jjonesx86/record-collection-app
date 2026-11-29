/**
 * Explore: the collections in your group (yours first), then the Leaderboard
 * and "Recent Activity" — the newest albums and milestones in your group, one
 * row per person per day. Tapping a collection opens it (/c?id=<user id>);
 * tapping a cover opens that album (yours: the album page; others:
 * /c?id=<user id>&a=<record id>).
 *
 * Who you see is your group (Settings → Group); collections are private
 * otherwise. A public link (Settings) is separate, for people without an account.
 */
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Href, router, useFocusEffect } from 'expo-router';
import { ActivityItem, cachedSharedCollections, collectionHref, FamilyEvent, fetchFamilyEvents, fetchMyGroup, fetchSharedCollections, getCurrentUser, Group, SharedCollection } from '../../src/services/supabase';
import { computeLeaderboard, computeMilestones, Leaderboard, Milestone, Ranked } from '../../src/services/leaderboard';
import { ActivityGroup, groupActivity, groupVerb, timeAgo } from '../../src/services/activity';
import { colors, radius, type, webHover, SAFE_NONE } from '../../src/theme';
import { Thumb } from '../../src/components/Thumb';
import { EmptyState } from '../../src/components/EmptyState';
import { AlbumArtImage } from '../../src/components/AlbumArtImage';
import { errorMessage } from '../../src/services/notify';

const MAX_WIDTH = 900;

export default function ExploreScreen() {
  const [collections, setCollections] = useState<SharedCollection[]>([]);
  const [myId, setMyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<FamilyEvent[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  // undefined = not loaded yet; null = not in a group.
  const [group, setGroup] = useState<Group | null | undefined>(undefined);
  const { width } = useWindowDimensions();

  const show = (shared: SharedCollection[], me: string | null) => {
    // Your own collection first, then alphabetical. Empty collections aren't
    // worth a visit; keep your own so you can see it's listed.
    const list = shared
      .filter((c) => c.albums + c.wishlist > 0 || c.user_id === me)
      .sort((a, b) =>
        Number(b.user_id === me) - Number(a.user_id === me) ||
        a.collection_name.localeCompare(b.collection_name)
      );
    setCollections(list);
    setMyId(me);
  };

  const load = useCallback(async () => {
    try {
      const [shared, user] = await Promise.all([fetchSharedCollections(), getCurrentUser()]);
      show(shared, user?.id ?? null);
      setError(null);
      fetchMyGroup().then(setGroup).catch(() => {});
      // The feed is extra: if it fails, the collections still show.
      fetchFamilyEvents().then(setEvents).catch(() => setEvents((e) => e ?? []));
    } catch (e) {
      setError(errorMessage(e, 'Could not load collections.'));
    }
  }, []);

  // Runs on first show and whenever the tab is revisited (sharing may have
  // been switched in Settings). A list seen earlier in this tab shows at once.
  useFocusEffect(useCallback(() => {
    const cached = cachedSharedCollections();
    if (cached) getCurrentUser().then((u) => { show(cached, u?.id ?? null); setLoading(false); });
    load().finally(() => setLoading(false));
  }, [load])); // eslint-disable-line react-hooks/exhaustive-deps

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator size="large" color="#5BB8FF" />
      </View>
    );
  }

  const contentWidth = Math.min(width, MAX_WIDTH);
  const twoColumns = contentWidth >= 640;
  const cardWidth = twoColumns ? (contentWidth - 32 - 12) / 2 : contentWidth - 32;

  return (
    <SafeAreaView style={styles.container} edges={SAFE_NONE}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { maxWidth: MAX_WIDTH }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" />}
      >
        {group === null ? (
          <TouchableOpacity
            style={styles.banner}
            onPress={() => router.push('/group' as Href)}
            activeOpacity={0.8}
            accessibilityRole="button"
          >
            <Ionicons name="people-outline" size={20} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>You're not in a group yet</Text>
              <Text style={styles.bannerText}>
                Create a group for your family and friends, or join one with an invite link, to see each other's collections.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ) : group ? (
          <TouchableOpacity
            style={styles.groupRow}
            onPress={() => router.push('/group' as Href)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`${group.name}: group members and invite link`}
          >
            <Ionicons name="people" size={18} color={colors.accent} />
            <Text style={styles.groupName} numberOfLines={1}>{group.name}</Text>
            <Text style={styles.groupCount}>
              · {group.members.length} {group.members.length === 1 ? 'person' : 'people'}
            </Text>
            <View style={styles.flexSpacer} />
            <Text style={styles.groupInvite}>Invite</Text>
          </TouchableOpacity>
        ) : null}

        {error ? (
          <Text style={styles.error}>{error}</Text>
        ) : collections.length === 0 ? (
          <EmptyState icon="people-outline" title="No collections yet" message="Invite people to your group to see their collections here." />
        ) : (
          <View style={styles.grid}>
            {collections.map((c) => (
              <CollectionCard key={c.user_id} collection={c} width={cardWidth} />
            ))}
          </View>
        )}

        {events && events.length ? (
          <>
            <FamilyLeaderboard board={computeLeaderboard(events)} stacked={contentWidth < 600} />
            <RecentlyAdded
              groups={groupActivity(toActivity(events))}
              milestones={computeMilestones(events)}
              myId={myId}
              showAll={showAll}
              onShowAll={() => setShowAll(true)}
            />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const FIRST_ROWS = 6;

/** Newest 40 albums as feed items. */
function toActivity(events: FamilyEvent[]): ActivityItem[] {
  return [...events]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 40)
    .map((e) => ({
      record_id: e.record_id, user_id: e.user_id, artist: e.artist, album: e.album, album_art_url: e.album_art_url,
      is_wishlist: e.is_wishlist, created_at: e.created_at, collection_name: e.collection_name, slug: e.slug,
      profile_image_url: e.profile_image_url,
    }));
}

/** Three small competitions that reset or reward effort, so anyone can win.
 * Titled just "Leaderboard": not everyone on Vinyly is family. */
function FamilyLeaderboard({ board, stacked }: { board: Leaderboard; stacked: boolean }) {
  // Phones: one full-width row per competition; wider screens: three tiles.
  return (
    <View style={styles.board}>
      <Text style={styles.feedTitle}>Leaderboard</Text>
      <View style={[styles.boardRow, stacked && styles.boardStacked]}>
        <BoardTile icon="trophy" title={`Top collector · ${board.monthLabel}`} rows={board.topCollector} unit={(n) => `${n} album${n === 1 ? '' : 's'}`} empty="Nobody yet this month. Add an album to take the lead!" />
        <BoardTile icon="flame" title="Hot streak" rows={board.streaks} unit={(n) => `${n} week${n === 1 ? '' : 's'}`} empty="Add an album this week to start a streak." />
        <BoardTile icon="gift" gold title={`Wish-list wins · ${new Date().getFullYear()}`} rows={board.wishWins} unit={(n) => `${n} found`} empty={'Tap "I bought this!" on a wish-list album to score.'} />
      </View>
    </View>
  );
}

function BoardTile({ icon, title, rows, unit, empty, gold }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; rows: Ranked[]; unit: (n: number) => string; empty: string; gold?: boolean;
}) {
  const [first, ...rest] = rows;
  const tint = gold ? colors.gold : colors.accent;
  return (
    <View style={styles.tile}>
      <View style={styles.tileHead}>
        <Ionicons name={icon} size={14} color={tint} />
        <Text style={styles.tileTitle} numberOfLines={2}>{title}</Text>
      </View>
      {first ? (
        <>
          <View style={styles.winner}>
            {first.avatar ? (
              <Thumb uri={first.avatar} size={36} style={styles.winnerAvatar} />
            ) : (
              <View style={[styles.winnerAvatar, styles.avatarPlaceholder]}><Ionicons name="disc" size={18} color={colors.textSecondary} /></View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.winnerName} numberOfLines={1}>{first.name}</Text>
              <Text style={[styles.winnerValue, { color: tint }]}>{unit(first.value)}</Text>
            </View>
          </View>
          {rest.length ? (
            <Text style={styles.runnersUp} numberOfLines={2}>
              {rest.slice(0, 3).map((r) => `${r.name} ${r.value}`).join('  ·  ')}
            </Text>
          ) : null}
        </>
      ) : (
        <Text style={styles.tileEmpty}>{empty}</Text>
      )}
    </View>
  );
}

function MilestoneRow({ m, mine }: { m: Milestone; mine: boolean }) {
  const open = () => {
    if (m.kind !== 'shared') return;
    if (mine) router.push(`/collection/${m.recordId}` as Href);
    else router.push(collectionHref(m.person.userId, m.recordId) as Href);
  };
  return (
    <TouchableOpacity style={styles.milestone} onPress={open} disabled={m.kind !== 'shared'} activeOpacity={0.8}>
      <Text style={styles.milestoneEmoji}>{m.kind === 'count' ? '🎉' : '🤝'}</Text>
      {m.kind === 'shared' && m.cover ? <AlbumArtImage uri={m.cover} size={40} style={{ borderRadius: 4 }} /> : null}
      <Text style={styles.milestoneText} numberOfLines={3}>
        <Text style={styles.activityName}>{m.person.name}</Text>
        {m.kind === 'count'
          ? <> reached <Text style={styles.activityWhat}>{m.count} albums</Text></>
          : <> also owns <Text style={styles.activityWhat}>{m.album}</Text>. {m.firstOwner} had it first</>}
        <Text style={styles.activityWhen}>{`  ·  ${timeAgo(m.at)}`}</Text>
      </Text>
    </TouchableOpacity>
  );
}

type FeedRow = { at: string; key: string; group?: ActivityGroup; milestone?: Milestone };

function RecentlyAdded({ groups, milestones, myId, showAll, onShowAll }: {
  groups: ActivityGroup[]; milestones: Milestone[]; myId: string | null; showAll: boolean; onShowAll: () => void;
}) {
  // Albums and milestones on one timeline, newest first.
  const oldest = groups.length ? groups[groups.length - 1].newest : '';
  const rows: FeedRow[] = [
    ...groups.map((g) => ({ at: g.newest, key: g.key, group: g })),
    ...milestones.filter((m) => m.at >= oldest).map((m) => ({ at: m.at, key: m.key, milestone: m })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const shown = showAll ? rows : rows.slice(0, FIRST_ROWS);
  return (
    <View style={styles.feed}>
      <Text style={styles.feedTitle}>Recent Activity</Text>
      {shown.map((r) =>
        r.group ? (
          <ActivityRow key={r.key} group={r.group} mine={r.group.userId === myId} />
        ) : (
          <MilestoneRow key={r.key} m={r.milestone as Milestone} mine={r.milestone?.person.userId === myId} />
        )
      )}
      {!showAll && rows.length > FIRST_ROWS ? (
        <TouchableOpacity style={styles.more} onPress={onShowAll} accessibilityRole="button">
          <Text style={styles.moreText}>Show more</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function ActivityRow({ group: g, mine }: { group: ActivityGroup; mine: boolean }) {
  const { verb, what } = groupVerb(g);
  const open = (it: ActivityItem) => {
    if (mine) router.push(`/collection/${it.record_id}` as Href);
    else router.push(collectionHref(g.userId, it.record_id) as Href);
  };
  const size = 64;
  return (
    <View style={styles.activity}>
      <View style={styles.activityHead}>
        {g.profileImageUrl ? (
          <Thumb uri={g.profileImageUrl} size={28} style={styles.activityAvatar} />
        ) : (
          <View style={[styles.activityAvatar, styles.avatarPlaceholder]}>
            <Ionicons name="disc" size={14} color={colors.textSecondary} />
          </View>
        )}
        <Text style={styles.activityText} numberOfLines={2}>
          <Text style={styles.activityName}>{g.collectionName}</Text>
          {` ${verb} `}
          <Text style={[styles.activityWhat, g.wishlist && { color: colors.gold }]}>{what}</Text>
          <Text style={styles.activityWhen}>{`  ·  ${timeAgo(g.newest)}`}</Text>
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {g.items.map((it) => (
          <TouchableOpacity
            key={it.record_id}
            onPress={() => open(it)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`${it.album} by ${it.artist}`}
            style={[styles.stripItem, { width: size }]}
          >
            <AlbumArtImage uri={it.album_art_url ?? undefined} size={size} style={[styles.stripCover, g.wishlist && styles.stripCoverWish]} />
            <Text style={styles.stripTitle} numberOfLines={1}>{it.album}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

function CollectionCard({ collection: c, width }: { collection: SharedCollection; width: number }) {
  const tile = 36;
  return (
    <TouchableOpacity
      style={[styles.card, { width }]}
      onPress={() => router.push(collectionHref(c.user_id) as Href)}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`Open ${c.collection_name}`}
    >
      {c.profile_image_url ? (
        <Thumb uri={c.profile_image_url} size={56} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.avatarPlaceholder]}>
          <Ionicons name="disc" size={26} color="rgba(255,255,255,0.7)" />
        </View>
      )}
      <View style={styles.cardBody}>
        <Text style={styles.name} numberOfLines={1}>{c.collection_name}</Text>
        <Text style={styles.counts}>
          {c.albums} album{c.albums === 1 ? '' : 's'}
          {c.wishlist ? <Text style={styles.wish}>{`  ·  ${c.wishlist} on wish list`}</Text> : null}
        </Text>
        {c.covers.length ? (
          <View style={styles.covers}>
            {c.covers.map((uri) => (
              <Thumb key={uri} uri={uri} size={tile} style={{ width: tile, height: tile, borderRadius: 4 }} />
            ))}
          </View>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.4)" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a1a2e' },
  centered: { alignItems: 'center', justifyContent: 'center' },
  scroll: { width: '100%', alignSelf: 'center', padding: 16, paddingBottom: 32, gap: 12 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(91,184,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(91,184,255,0.3)',
  },
  bannerTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  groupRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14,
    backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 14, ...webHover,
  },
  groupName: { ...type.cardTitle, flexShrink: 1 },
  groupCount: { ...type.secondary },
  flexSpacer: { flex: 1 },
  groupInvite: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  bannerText: { color: 'rgba(255,255,255,0.7)', fontSize: 13, marginTop: 2, lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#23233a',
  },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  avatarPlaceholder: { backgroundColor: '#2f2f4a', alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, minWidth: 0 },
  name: { ...type.cardTitle },
  counts: { color: 'rgba(255,255,255,0.6)', fontSize: 13, marginTop: 3 },
  wish: { color: '#F5A623' },
  covers: { flexDirection: 'row', gap: 4, marginTop: 10 },
  empty: { color: 'rgba(255,255,255,0.6)', textAlign: 'center', marginTop: 40, fontSize: 15 },
  error: { color: colors.danger, textAlign: 'center', marginTop: 40, fontSize: 15 },

  // Recently added
  feed: { marginTop: 12, gap: 14 },
  feedTitle: { ...type.heading, marginBottom: 2 },
  activity: { backgroundColor: colors.card, borderRadius: radius.lg, paddingVertical: 12, gap: 10 },
  activityHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  activityAvatar: { width: 28, height: 28, borderRadius: 14 },
  activityText: { flex: 1, color: colors.textSecondary, fontSize: 14, lineHeight: 19 },
  activityName: { color: colors.text, fontWeight: '700' },
  activityWhat: { color: colors.text, fontWeight: '600' },
  activityWhen: { color: colors.textMuted },
  strip: { paddingHorizontal: 14, gap: 10 },
  stripItem: { ...webHover },
  stripCover: { borderRadius: 6 },
  stripCoverWish: { borderWidth: 2, borderColor: colors.gold },
  stripTitle: { marginTop: 5, color: colors.textSecondary, fontSize: 11 },
  board: { marginTop: 12, gap: 10 },
  boardRow: { flexDirection: 'row', gap: 8 },
  boardStacked: { flexDirection: 'column' },
  tile: { flex: 1, minWidth: 0, backgroundColor: colors.card, borderRadius: radius.lg, padding: 10, gap: 8 },
  tileHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  tileTitle: { flex: 1, color: colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.3, textTransform: 'uppercase' },
  winner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  winnerAvatar: { width: 36, height: 36, borderRadius: 18 },
  winnerName: { color: colors.text, fontSize: 13, fontWeight: '700' },
  winnerValue: { fontSize: 13, fontWeight: '700', marginTop: 1 },
  runnersUp: { color: colors.textMuted, fontSize: 11, lineHeight: 15 },
  tileEmpty: { color: colors.textSecondary, fontSize: 12, lineHeight: 16 },
  milestone: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.lg, padding: 12 },
  milestoneEmoji: { fontSize: 20 },
  milestoneText: { flex: 1, color: colors.textSecondary, fontSize: 14, lineHeight: 19 },
  more: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: colors.card, ...webHover },
  moreText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
});
