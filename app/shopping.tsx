import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Href, router, Stack } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Thumb } from '../src/components/Thumb';
import { EmptyState } from '../src/components/EmptyState';
import { deleteRecord, fetchFamilyEvents, getCurrentUser, markWishlistBought, updateRecord } from '../src/services/supabase';
import { sectionsByLetter, shoppingList, ShoppingItem, Wanter } from '../src/services/storeMode';
import { useCollectionStore } from '../src/store/collectionStore';
import { confirmThen, errorMessage } from '../src/services/notify';
import { colors, column, radius, type, webHover, SAFE_BOTTOM } from '../src/theme';

/**
 * Shopping list (store mode, Nov 2026): every wish list you can see (shared
 * collections plus yours) as one list, one row per album with who wants it,
 * sorted and lettered by artist like a record store's bins ("The Beatles"
 * under B). The last list is saved on the device, so it opens with no signal.
 *
 * Albums on YOUR wish list have a checkbox (a basket): tick them as you pick
 * them up, then "I bought these" moves them all to your collection (with
 * Undo), or "Remove from wish list" deletes them (with a confirm). Albums only
 * others want have no checkbox — you can't change other people's lists.
 */
const CACHE_KEY = 'vinyly-shopping-list';
const BASKET_KEY = 'vinyly-shopping-basket';
const FILTER_KEY = 'vinyly-shopping-filter';
const UNDO_MS = 8000;

type Cache = { items: ShoppingItem[]; myId: string | null; at: number };
type Done = { text: string; undoIds: string[] };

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

const albums = (n: number) => `${n} ${n === 1 ? 'album' : 'albums'}`;

export default function ShoppingListScreen() {
  // Saved copies are read after mount (static pages pre-render without a window).
  const [cache, setCache] = useState<Cache | null>(null);
  const [basket, setBasket] = useState<string[]>([]); // your wish-list record ids
  const [filter, setFilter] = useState<string>('all'); // 'all' or a user_id
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    setBasket(load<string[]>(BASKET_KEY, []));
    setFilter(load<string>(FILTER_KEY, 'all'));
    refresh();
    return () => { if (undoTimer.current) clearTimeout(undoTimer.current); };
  }, [refresh]);

  const items = cache?.items ?? [];
  const myId = cache?.myId ?? null;
  const mine = (it: ShoppingItem) => it.wanters.find((w) => w.user_id === myId);

  // The basket only holds albums still on your wish list.
  const myIds = useMemo(() => new Set(items.map((it) => mine(it)?.record_id).filter(Boolean) as string[]), [items, myId]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = basket.filter((id) => myIds.has(id));
  const selectedSet = new Set(selected);

  const setBasketSaved = (ids: string[]) => { setBasket(ids); save(BASKET_KEY, ids); };
  const toggle = (id: string) => setBasketSaved(selectedSet.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);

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
  const mineShown = shown.filter((it) => mine(it)).length;
  const chooseFilter = (f: string) => { setFilter(f); save(FILTER_KEY, f); };

  const showDone = (d: Done) => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setDone(d);
    undoTimer.current = setTimeout(() => setDone(null), UNDO_MS);
  };

  // ── Actions on the basket ──────────────────────────────────────────────
  const boughtThese = async () => {
    if (!selected.length || busy) return;
    setBusy(true);
    const moved: string[] = [];
    let removed = 0, failed = 0;
    for (const id of selected) {
      try {
        const r = await markWishlistBought(id);
        if (r === 'moved') { moved.push(id); useCollectionStore.getState().updateRecord(id, { is_wishlist: false }); }
        else { removed++; useCollectionStore.getState().removeRecord(id); }
      } catch {
        failed++;
      }
    }
    setBasketSaved([]);
    setBusy(false);
    const parts = [`Moved ${albums(moved.length)} to your collection`];
    if (removed) parts.push(`${removed} you already owned came off your wish list`);
    if (failed) parts.push(`${failed} couldn't be moved (check your connection)`);
    showDone({ text: parts.join(' · '), undoIds: moved });
    refresh();
  };

  const undo = async () => {
    if (!done?.undoIds.length || busy) return;
    const ids = done.undoIds;
    setDone(null);
    setBusy(true);
    for (const id of ids) {
      try {
        await updateRecord(id, { is_wishlist: true });
        useCollectionStore.getState().updateRecord(id, { is_wishlist: true });
      } catch { /* leave it in the collection */ }
    }
    setBasketSaved(ids);
    setBusy(false);
    refresh();
  };

  const removeThese = () => {
    if (!selected.length || busy) return;
    const n = selected.length;
    confirmThen(
      `Remove ${albums(n)} from your wish list?`,
      n === 1 ? 'It will be deleted from your wish list.' : 'They will be deleted from your wish list.',
      'Remove',
      async () => {
        setBusy(true);
        const ids = [...selected];
        let failed = 0;
        for (const id of ids) {
          try { await deleteRecord(id); useCollectionStore.getState().removeRecord(id); } catch { failed++; }
        }
        setBasketSaved([]);
        setBusy(false);
        showDone({ text: `Removed ${albums(ids.length - failed)} from your wish list${failed ? ` · ${failed} failed` : ''}`, undoIds: [] });
        refresh();
      },
    );
  };

  // Your own copy opens your album page; someone else's opens their public page's album sheet.
  const open = (it: ShoppingItem) => {
    const w = mine(it) ?? it.wanters[0];
    if (!w) return;
    if (w.user_id === myId) router.push(`/collection/${w.record_id}` as Href);
    else if (w.slug) router.push(`/c?u=${encodeURIComponent(w.slug)}&a=${w.record_id}` as Href);
  };

  const barVisible = selected.length > 0 || !!done;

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
      <ScrollView contentContainerStyle={[styles.scroll, barVisible && styles.scrollWithBar]}>
        <View style={styles.inner}>
          <Text style={styles.intro}>
            Everyone's wish lists, sorted by artist like the record bins. Tick albums from your wish list as you pick them up, then mark them bought.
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

          <Text style={styles.count}>
            {albums(shown.length)}{mineShown ? ` · ${mineShown} on your wish list` : ''}
          </Text>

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
                    const my = mine(it);
                    const ticked = !!my && selectedSet.has(my.record_id);
                    return (
                      <View key={it.key} style={[styles.row, i > 0 && styles.rowDivider, ticked && styles.rowTicked]}>
                        {my ? (
                          <TouchableOpacity
                            onPress={() => toggle(my.record_id)}
                            style={styles.tick}
                            disabled={busy}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: ticked }}
                            accessibilityLabel={`Select ${it.album}`}
                          >
                            <Ionicons name={ticked ? 'checkbox' : 'square-outline'} size={24} color={ticked ? colors.gold : colors.textMuted} />
                          </TouchableOpacity>
                        ) : (
                          // Someone else's wish: nothing you can do to it here.
                          <View style={styles.tick}>
                            <Ionicons name="gift-outline" size={20} color={colors.textMuted} />
                          </View>
                        )}
                        <TouchableOpacity style={styles.rowMain} onPress={() => open(it)} accessibilityRole="link">
                          {it.cover ? <Thumb uri={it.cover} size={48} style={styles.cover} /> : <View style={[styles.cover, styles.coverEmpty]} />}
                          <View style={styles.rowText}>
                            <Text style={styles.artist} numberOfLines={1}>{it.artist}</Text>
                            <Text style={styles.album} numberOfLines={1}>{it.album}</Text>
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

      {barVisible ? (
        <View style={styles.bar}>
          <View style={styles.barInner}>
            {selected.length ? (
              <>
                <View style={styles.barTop}>
                  <Text style={styles.barCount}>{albums(selected.length)} selected</Text>
                  <TouchableOpacity onPress={() => setBasketSaved([])} disabled={busy} accessibilityRole="button" style={webHover}>
                    <Text style={styles.link}>Clear</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.barButtons}>
                  <TouchableOpacity style={[styles.btn, styles.btnGold]} onPress={boughtThese} disabled={busy} accessibilityRole="button">
                    {busy ? <ActivityIndicator color={colors.onGold} /> : (
                      <Text style={styles.btnGoldText}>I bought {selected.length === 1 ? 'it' : 'these'}!</Text>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.btn, styles.btnDanger]} onPress={removeThese} disabled={busy} accessibilityRole="button">
                    <Text style={styles.btnDangerText}>Remove from wish list</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : done ? (
              <View style={styles.doneRow}>
                <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                <Text style={styles.doneText}>{done.text}</Text>
                {done.undoIds.length ? (
                  <TouchableOpacity onPress={undo} disabled={busy} accessibilityRole="button" style={webHover}>
                    <Text style={styles.undo}>Undo</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingBottom: 32 },
  scrollWithBar: { paddingBottom: 150 },
  inner: { ...column(), paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  headerBtn: { paddingHorizontal: 12, paddingVertical: 6, ...webHover },
  intro: { ...type.secondary },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { backgroundColor: colors.card, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 14, maxWidth: 220, ...webHover },
  chipOn: { backgroundColor: colors.gold },
  chipText: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: colors.onGold },
  count: { ...type.caption },
  link: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  offline: { ...type.caption, color: colors.gold },
  spinner: { marginTop: 40 },
  section: { gap: 6 },
  letter: { ...type.section },
  group: { backgroundColor: colors.card, borderRadius: radius.md, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowTicked: { backgroundColor: colors.goldSoft },
  tick: { width: 48, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, ...webHover },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingRight: 12, ...webHover },
  cover: { width: 48, height: 48, borderRadius: 6 },
  coverEmpty: { backgroundColor: colors.placeholder },
  rowText: { flex: 1, gap: 1 },
  artist: { ...type.cardTitle, fontSize: 15 },
  album: { ...type.secondary, color: colors.text },
  wanters: { ...type.caption, color: colors.gold },
  bar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: colors.bgDeep, borderTopWidth: 1, borderTopColor: colors.border,
  },
  barInner: { ...column(), paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, gap: 10 },
  barTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  barCount: { ...type.cardTitle },
  barButtons: { flexDirection: 'row', gap: 8 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 10, minHeight: 46, ...webHover },
  btnGold: { backgroundColor: colors.gold },
  btnGoldText: { color: colors.onGold, fontSize: 15, fontWeight: '800' },
  btnDanger: { backgroundColor: colors.dangerSoft },
  btnDangerText: { color: colors.danger, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46 },
  doneText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 19 },
  undo: { color: colors.accent, fontSize: 15, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 6 },
});
