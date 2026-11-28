/**
 * Explore: a directory of shared collections. Tapping one opens its public
 * page (/c?u=<slug>), the same page people see from a shared link.
 *
 * Sharing is the single visibility switch (Settings → Collection Profile →
 * Share my collection): shared = listed here + public link; not shared =
 * private (the database lets only the owner read it).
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
import { Ionicons } from '@expo/vector-icons';
import { Href, router, useFocusEffect } from 'expo-router';
import { cachedSharedCollections, fetchSharedCollections, getCurrentUser, SharedCollection } from '../src/services/supabase';
import { Thumb } from '../src/components/Thumb';
import { EmptyState } from '../src/components/EmptyState';

const MAX_WIDTH = 900;

export default function ExploreScreen() {
  const [collections, setCollections] = useState<SharedCollection[]>([]);
  const [myId, setMyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load collections.');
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

  const iAmShared = !!myId && collections.some((c) => c.user_id === myId);
  const contentWidth = Math.min(width, MAX_WIDTH);
  const twoColumns = contentWidth >= 640;
  const cardWidth = twoColumns ? (contentWidth - 32 - 12) / 2 : contentWidth - 32;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { maxWidth: MAX_WIDTH }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" />}
      >
        {!iAmShared && myId ? (
          <TouchableOpacity
            style={styles.banner}
            onPress={() => router.push('/account' as Href)}
            activeOpacity={0.8}
            accessibilityRole="button"
          >
            <Ionicons name="eye-off-outline" size={20} color="#5BB8FF" />
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>Your collection is private</Text>
              <Text style={styles.bannerText}>
                Turn on Share my collection in Settings to appear here and get a link to send people.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.5)" />
          </TouchableOpacity>
        ) : null}

        {error ? (
          <Text style={styles.error}>{error}</Text>
        ) : collections.length === 0 ? (
          <EmptyState icon="people-outline" title="No shared collections yet" message="When family members turn on sharing, their collections appear here." />
        ) : (
          <View style={styles.grid}>
            {collections.map((c) => (
              <CollectionCard key={c.user_id} collection={c} mine={c.user_id === myId} width={cardWidth} />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function CollectionCard({ collection: c, mine, width }: { collection: SharedCollection; mine: boolean; width: number }) {
  const tile = 36;
  return (
    <TouchableOpacity
      style={[styles.card, { width }]}
      onPress={() => router.push(`/c?u=${encodeURIComponent(c.slug)}` as Href)}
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
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>{c.collection_name}</Text>
          {mine ? <Text style={styles.youBadge}>You</Text> : null}
        </View>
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
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { color: '#fff', fontSize: 17, fontWeight: '700', flexShrink: 1 },
  youBadge: {
    color: '#1a1a2e',
    backgroundColor: '#5BB8FF',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  counts: { color: 'rgba(255,255,255,0.6)', fontSize: 13, marginTop: 3 },
  wish: { color: '#F5A623' },
  covers: { flexDirection: 'row', gap: 4, marginTop: 10 },
  empty: { color: 'rgba(255,255,255,0.6)', textAlign: 'center', marginTop: 40, fontSize: 15 },
  error: { color: '#FF6B6B', textAlign: 'center', marginTop: 40, fontSize: 15 },
});
