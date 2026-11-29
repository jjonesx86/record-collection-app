import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Href, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Thumb } from '../../src/components/Thumb';
import { EmptyState } from '../../src/components/EmptyState';
import { claimGift, collectionHref, deleteRecord, fetchFamilyEvents, fetchGiftClaims, getCurrentUser, GiftClaim, markWishlistBought, unclaimGift, updateRecord } from '../../src/services/supabase';
import { sectionsByLetter, shoppingList, ShoppingItem, Wanter } from '../../src/services/storeMode';
import { useCollectionStore } from '../../src/store/collectionStore';
import { confirmThen, errorMessage } from '../../src/services/notify';
import { colors, column, radius, type, webHover, SAFE_NONE } from '../../src/theme';

/**
 * Shop tab (store mode, Nov 2026; a tab of its own since Nov 29, URL
 * /shopping): every wish list you can see (shared
 * collections plus yours) as one list, one row per album with who wants it,
 * sorted and lettered by artist like a record store's bins ("The Beatles"
 * under B). The last list is saved on the device, so it opens with no signal.
 *
 * Albums on YOUR wish list have a checkbox (a basket): tick them as you pick
 * them up, then "I bought these" moves them all to your collection (with
 * Undo), or "Remove from wish list" deletes them (with a confirm). Albums only
 * others want have a gift button instead: "I'm getting this" (gift claiming,
 * Dec 2026) — the rest of the group sees it's taken, the person who wants it
 * never does. "Gifts I'm getting" filters to the ones you claimed.
 */
const CACHE_KEY = 'vinyly-shopping-list';
const BASKET_KEY = 'vinyly-shopping-basket';
const FILTER_KEY = 'vinyly-shopping-filter';
const UNDO_MS = 8000;

type Cache = { items: ShoppingItem[]; myId: string | null; at: number; claims?: GiftClaim[] };
type Done = { text: string; undoIds: string[]; undoClaim?: string };
const GIFTS = 'gifts'; // filter: gifts you're getting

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
      const [events, user, claims] = await Promise.all([fetchFamilyEvents(), getCurrentUser(), fetchGiftClaims().catch(() => [] as GiftClaim[])]);
      const myId = user?.id ?? null;
      const next = { items: shoppingList(events, myId), myId, at: Date.now(), claims };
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
  const claimOf = useMemo(() => new Map((cache?.claims ?? []).map((c) => [c.record_id, c])), [cache]);
  const gifting = (it: ShoppingItem) => it.wanters.some((w) => claimOf.get(w.record_id)?.claimer_id === myId);
  const [claiming, setClaiming] = useState<string | null>(null);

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

  const giftCount = items.filter(gifting).length;
  const activeFilter = filter === GIFTS ? (giftCount ? GIFTS : 'all')
    : filter !== 'all' && people.some((p) => p.user_id === filter) ? filter : 'all';
  const shown = activeFilter === 'all' ? items
    : activeFilter === GIFTS ? items.filter(gifting)
    : items.filter((it) => it.wanters.some((w) => w.user_id === activeFilter));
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

  // ── Gift claiming ("I'm getting this") on albums only others want ─────────
  // One other person wants it → the gift button claims theirs. Several → open
  // the album (claims are per person, made in the album sheet).
  const claimable = (it: ShoppingItem) => it.wanters.filter((w) => w.user_id !== myId);
  const toggleGift = async (it: ShoppingItem) => {
    const others = claimable(it);
    if (others.length !== 1) { open(it); return; }
    const w = others[0];
    const c = claimOf.get(w.record_id);
    if (c && c.claimer_id !== myId) return; // someone else is getting it
    setClaiming(w.record_id);
    try {
      if (c) { await unclaimGift(w.record_id); showDone({ text: `Not getting ${it.album} after all`, undoIds: [] }); }
      else { await claimGift(w.record_id); showDone({ text: `You're getting ${it.album} for ${w.collection_name}. They won't see it.`, undoIds: [], undoClaim: w.record_id }); }
    } catch (e) {
      setError(errorMessage(e, 'Could not save that. Check your connection.'));
    } finally {
      setClaiming(null);
      refresh();
    }
  };
  const undoClaim = async (recordId: string) => {
    setDone(null);
    try { await unclaimGift(recordId); } catch { /* shown on refresh */ }
    refresh();
  };

  // Your own copy opens your album page; someone else's opens their public page's album sheet.
  const open = (it: ShoppingItem) => {
    const w = mine(it) ?? it.wanters[0];
    if (!w) return;
    if (w.user_id === myId) router.push(`/collection/${w.record_id}` as Href);
    else router.push(collectionHref(w.user_id, w.record_id) as Href);
  };

  const barVisible = selected.length > 0 || !!done;

  return (
    <SafeAreaView style={styles.container} edges={SAFE_NONE}>
      <ScrollView contentContainerStyle={[styles.scroll, barVisible && styles.scrollWithBar]}>
        <View style={styles.inner}>
          <Text style={styles.intro}>
            Everyone's wish lists, sorted by artist like the record bins. Tick albums from your wish list as you pick them up, then mark them bought. Tap the gift on someone else's to say you're getting it: your group sees it's taken, they don't.
          </Text>

          {people.length > 1 || giftCount ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {[{ user_id: 'all', collection_name: 'Everyone' } as Wanter,
                ...(giftCount ? [{ user_id: GIFTS, collection_name: `🎁 Gifts I'm getting (${giftCount})` } as Wanter] : []),
                ...people].map((p) => {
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
            {albums(shown.length)}{mineShown ? ` · ${mineShown} on your wish list` : ''}{giftCount && activeFilter !== GIFTS ? ` · ${giftCount} ${giftCount === 1 ? 'gift' : 'gifts'} you're getting` : ''}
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
                        ) : (() => {
                          // Someone else's wish: "I'm getting this" (gift claim).
                          const others = claimable(it);
                          const c = others.length === 1 ? claimOf.get(others[0].record_id) : undefined;
                          const state = c ? (c.claimer_id === myId ? 'mine' : 'taken') : 'free';
                          return (
                            <TouchableOpacity
                              onPress={() => toggleGift(it)}
                              style={styles.tick}
                              disabled={busy || !!claiming || state === 'taken'}
                              accessibilityRole="button"
                              accessibilityLabel={state === 'mine' ? `Not getting ${it.album} after all` : state === 'taken' ? `${c?.claimer_name} is getting ${it.album}` : `I'm getting ${it.album}`}
                            >
                              {claiming && others.some((w) => w.record_id === claiming) ? <ActivityIndicator size="small" color={colors.gold} /> : (
                                <Ionicons name={state === 'free' ? 'gift-outline' : 'gift'} size={22}
                                  color={state === 'mine' ? colors.gold : state === 'taken' ? colors.textMuted : colors.textSecondary} />
                              )}
                            </TouchableOpacity>
                          );
                        })()}
                        <TouchableOpacity style={styles.rowMain} onPress={() => open(it)} accessibilityRole="link">
                          {it.cover ? <Thumb uri={it.cover} size={48} style={styles.cover} /> : <View style={[styles.cover, styles.coverEmpty]} />}
                          <View style={styles.rowText}>
                            <Text style={styles.artist} numberOfLines={1}>{it.artist}</Text>
                            <Text style={styles.album} numberOfLines={1}>{it.album}</Text>
                            <Text style={styles.wanters} numberOfLines={2}>
                              {it.wanters.map((w, wi) => {
                                const c = w.user_id === myId ? undefined : claimOf.get(w.record_id);
                                return (
                                  <Text key={w.user_id}>
                                    {wi ? ', ' : ''}{w.collection_name}
                                    {c ? <Text style={c.claimer_id === myId ? styles.giftMine : styles.giftTaken}>
                                      {c.claimer_id === myId ? ' (you’re getting it)' : ` (${c.claimer_name} is getting it)`}
                                    </Text> : null}
                                  </Text>
                                );
                              })}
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
                {done.undoClaim ? (
                  <TouchableOpacity onPress={() => undoClaim(done.undoClaim!)} disabled={busy} accessibilityRole="button" style={webHover}>
                    <Text style={styles.undo}>Undo</Text>
                  </TouchableOpacity>
                ) : done.undoIds.length ? (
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
  giftMine: { color: colors.accent, fontWeight: '700' },
  giftTaken: { color: colors.textMuted },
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
