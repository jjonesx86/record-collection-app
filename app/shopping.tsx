import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Href, router, Stack } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Thumb } from '../src/components/Thumb';
import { EmptyState } from '../src/components/EmptyState';
import { fetchFamilyEvents, getCurrentUser } from '../src/services/supabase';
import { sectionsByLetter, shoppingList, ShoppingItem, Wanter } from '../src/services/storeMode';
import { errorMessage } from '../src/services/notify';
import { colors, column, radius, type, webHover, SAFE_BOTTOM } from '../src/theme';

/**
 * Shopping list (store mode, Nov 2026): every wish list you can see (shared
 * collections plus yours) as one list, one row per album with who wants it,
 * sorted and lettered by artist like a record store's bins ("The Beatles"
 * under B). Tick albums off as you find them. The last list is saved on the
 * device, so it still opens with no signal in the store.
 */
const CACHE_KEY = 'vinyly-shopping-list';
const TICKS_KEY = 'vinyly-shopping-ticks';
const FILTER_KEY = 'vinyly-shopping-filter';

type Cache = { items: ShoppingItem[]; myId: string | null; at: number };

function load<T>(key: string, fallback: T): T {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode etc. */ }
}

export default function ShoppingListScreen() {
  // Saved copies are read after mount (static pages pre-render without a window).
  const [cache, setCache] = useState<Cache | null>(null);
  const [ticks, setTicks] = useState<string[]>([]);
  const [filter, setFilter] = useState<string>('all'); // 'all' or a user_id
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [events, user] = await Promise.all([fetchFamilyEvents(), getCurrentUser()]);
      const myId = user?.id ?? null;
      const next = { items: shoppingList(events, myId), myId, at: Date.now() };
      setCache(next);
      save(CACHE_KEY, next);
    } catch (e) {
      setError(errorMessage(e, 'Could not load the shopping list.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setCache(load<Cache | null>(CACHE_KEY, null));
    setTicks(load<string[]>(TICKS_KEY, []));
    setFilter(load<string>(FILTER_KEY, 'all'));
    refresh();
  }, [refresh]);

  const items = cache?.items ?? [];
  const myId = cache?.myId ?? null;

  // People with something on their wish list: you first, then A–Z.
  const people = useMemo(() => {
    const m = new Map<string, Wanter>();
    for (const it of items) for (const w of it.wanters) if (!m.has(w.user_id)) m.set(w.user_id, w);
    return [...m.values()].sort((a, b) =>
      Number(b.user_id === myId) - Number(a.user_id === myId) || a.collection_name.localeCompare(b.collection_name));
  }, [items, myId]);

  const activeFilter = filter !== 'all' && people.some((p) => p.user_id === filter) ? filter : 'all';
  const shown = activeFilter === 'all' ? items : items.filter((it) => it.wanters.some((w) => w.user_id === activeFilter));
  const sections = sectionsByLetter(shown);
  const tickSet = new Set(ticks);
  const tickedCount = shown.filter((it) => tickSet.has(it.key)).length;

  const toggleTick = (key: string) => {
    const next = tickSet.has(key) ? ticks.filter((k) => k !== key) : [...ticks, key];
    setTicks(next);
    save(TICKS_KEY, next);
  };
  const clearTicks = () => { setTicks([]); save(TICKS_KEY, []); };
  const chooseFilter = (f: string) => { setFilter(f); save(FILTER_KEY, f); };

  // Your own copy opens your album page; someone else's opens their public page's album sheet.
  const open = (it: ShoppingItem) => {
    const w = it.wanters.find((x) => x.user_id === myId) ?? it.wanters[0];
    if (!w) return;
    if (w.user_id === myId) router.push(`/collection/${w.record_id}` as Href);
    else if (w.slug) router.push(`/c?u=${encodeURIComponent(w.slug)}&a=${w.record_id}` as Href);
  };

  return (
    <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
      <Stack.Screen
        options={{
          title: 'Shopping List',
          headerRight: () => (
            <TouchableOpacity
              onPress={() => router.push('/add/scan' as Href)}
              style={styles.headerBtn}
              accessibilityRole="button"
              accessibilityLabel="Scan a barcode"
            >
              <Ionicons name="barcode-outline" size={24} color={colors.accent} />
            </TouchableOpacity>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.inner}>
          <Text style={styles.intro}>
            Everyone's wish lists, sorted by artist like the record bins. Tick albums off as you find them.
          </Text>

          {people.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {[{ user_id: 'all', collection_name: 'Everyone' } as Wanter, ...people].map((p) => {
                const on = activeFilter === p.user_id;
                return (
                  <TouchableOpacity
                    key={p.user_id}
                    style={[styles.chip, on && styles.chipOn]}
                    onPress={() => chooseFilter(p.user_id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{p.collection_name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}

          <View style={styles.statusRow}>
            <Text style={styles.count}>
              {shown.length} {shown.length === 1 ? 'album' : 'albums'}
              {tickedCount ? ` · ${tickedCount} found` : ''}
            </Text>
            {tickedCount ? (
              <TouchableOpacity onPress={clearTicks} accessibilityRole="button" style={webHover}>
                <Text style={styles.link}>Clear ticks</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {error && cache ? (
            <Text style={styles.offline}>Offline? Showing the list saved {new Date(cache.at).toLocaleString()}.</Text>
          ) : null}

          {!cache && loading ? (
            <ActivityIndicator style={styles.spinner} color={colors.accent} />
          ) : !cache && error ? (
            <EmptyState icon="cloud-offline-outline" title="Couldn't load the shopping list" message={error} actionLabel="Try again" onAction={refresh} />
          ) : !shown.length ? (
            <EmptyState icon="gift-outline" title="No wish-list albums yet" message="Albums you and your family add to a wish list show up here." />
          ) : (
            sections.map((sec) => (
              <View key={sec.letter} style={styles.section}>
                <Text style={styles.letter}>{sec.letter}</Text>
                <View style={styles.group}>
                  {sec.items.map((it, i) => {
                    const ticked = tickSet.has(it.key);
                    return (
                      <View key={it.key} style={[styles.row, i > 0 && styles.rowDivider, ticked && styles.rowTicked]}>
                        <TouchableOpacity
                          onPress={() => toggleTick(it.key)}
                          style={styles.tick}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: ticked }}
                          accessibilityLabel={`Found ${it.album}`}
                        >
                          <Ionicons name={ticked ? 'checkbox' : 'square-outline'} size={24} color={ticked ? colors.success : colors.textMuted} />
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.rowMain} onPress={() => open(it)} accessibilityRole="link">
                          {it.cover ? <Thumb uri={it.cover} size={48} style={styles.cover} /> : <View style={[styles.cover, styles.coverEmpty]} />}
                          <View style={styles.rowText}>
                            <Text style={[styles.artist, ticked && styles.struck]} numberOfLines={1}>{it.artist}</Text>
                            <Text style={[styles.album, ticked && styles.struck]} numberOfLines={1}>{it.album}</Text>
                            <Text style={styles.wanters} numberOfLines={1}>
                              {it.wanters.map((w) => w.collection_name).join(', ')}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingBottom: 32 },
  inner: { ...column(), paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  headerBtn: { paddingHorizontal: 12, paddingVertical: 6, ...webHover },
  intro: { ...type.secondary },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { backgroundColor: colors.card, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 14, maxWidth: 220, ...webHover },
  chipOn: { backgroundColor: colors.gold },
  chipText: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: colors.onGold },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  count: { ...type.caption },
  link: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  offline: { ...type.caption, color: colors.gold },
  spinner: { marginTop: 40 },
  section: { gap: 6 },
  letter: { ...type.section },
  group: { backgroundColor: colors.card, borderRadius: radius.md, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowTicked: { opacity: 0.5 },
  tick: { paddingVertical: 14, paddingLeft: 12, paddingRight: 6, ...webHover },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingRight: 12, ...webHover },
  cover: { width: 48, height: 48, borderRadius: 6 },
  coverEmpty: { backgroundColor: colors.placeholder },
  rowText: { flex: 1, gap: 1 },
  artist: { ...type.cardTitle, fontSize: 15 },
  album: { ...type.secondary, color: colors.text },
  wanters: { ...type.caption, color: colors.gold },
  struck: { textDecorationLine: 'line-through' },
});
