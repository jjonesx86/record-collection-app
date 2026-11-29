import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Href, router } from 'expo-router';
import { FlipCover } from './FlipCover';
import { WhoHasIt } from './WhoHasIt';
import { useCollectionStore } from '../store/collectionStore';
import { findAlbumArt, findTracklist } from '../services/albumLookup';
import { getCurrentUser, insertRecord, moveToCollection, saveCover } from '../services/supabase';
import { matchOwn, spotifyUrl } from '../services/storeMode';
import { errorMessage } from '../services/notify';
import type { DiscogsResult, Track, VinylRecord } from '../types';
import { colors, radius, type, webHover } from '../theme';

type Destination = 'collection' | 'wishlist';
type Done = { kind: 'added' | 'bought'; record: VinylRecord; wishlist: boolean };

// A real <a target="_blank"> (React Native Web renders a View with href as a link).
const newTab = (url: string) => ({ href: url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } }) as object;

/**
 * Store mode: what a scanned record means for you, before anything is added.
 * Wish list first (with "I bought it"), then your own copy (same or other
 * pressing), then the family; add buttons only when you don't have it yet.
 */
export function ScanResultCard({ result, barcode, destination, onScanNext, onSearch }: {
  /** null = the barcode wasn't found. */
  result: DiscogsResult | null;
  barcode: string;
  destination: Destination;
  onScanNext: () => void;
  /** Search by name instead (optionally with this result prefilled). */
  onSearch: () => void;
}) {
  const records = useCollectionStore((s) => s.records);
  const addToStore = useCollectionStore((s) => s.addRecord);
  const updateStore = useCollectionStore((s) => s.updateRecord);
  const [myId, setMyId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [tracks, setTracks] = useState<Track[] | null | undefined>(undefined);
  const [loadingTracks, setLoadingTracks] = useState(false);

  useEffect(() => { getCurrentUser().then((u) => setMyId(u?.id ?? '')).catch(() => {}); }, []);

  // Tracklist for the back of the cover: one lookup per scan, in the background.
  useEffect(() => {
    if (!result) return;
    let cancelled = false;
    setTracks(undefined);
    setLoadingTracks(true);
    findTracklist({ artist: result.artist, album: result.title, discogs_id: result.discogs_id || undefined, musicbrainz_id: result.musicbrainz_id })
      .then(({ tracklist }) => { if (!cancelled) setTracks(tracklist ?? []); })
      .catch(() => { if (!cancelled) setTracks(null); })
      .finally(() => { if (!cancelled) setLoadingTracks(false); });
    return () => { cancelled = true; };
  }, [result]);

  if (!result) {
    return (
      <View style={styles.card}>
        <View style={styles.notFound}>
          <Ionicons name="help-circle-outline" size={34} color={colors.textMuted} />
          <Text style={styles.title}>Couldn't identify this barcode</Text>
          <Text style={styles.meta}>{barcode} isn't on Discogs or MusicBrainz. Try searching by name.</Text>
        </View>
        <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={onSearch} accessibilityRole="button">
          <Ionicons name="search" size={18} color={colors.onAccent} />
          <Text style={styles.btnPrimaryText}>Search by name</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btnGhost} onPress={onScanNext} accessibilityRole="button">
          <Text style={styles.btnGhostText}>Scan another</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const { owned, samePressing, wished } = matchOwn(records, result);
  const cover = result.cover_image ?? result.thumb;
  const meta = [result.year, result.label].filter(Boolean).join(' · ');

  const add = async (wishlist: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const rec = await insertRecord({
        artist: result.artist,
        album: result.title,
        genre: result.genre?.[0] || undefined,
        year: result.year || undefined,
        label: result.label || undefined,
        album_art_url: cover || undefined,
        discogs_id: result.discogs_id || undefined,
        musicbrainz_id: result.musicbrainz_id || undefined,
        is_wishlist: wishlist,
      });
      addToStore(rec);
      setDone({ kind: 'added', record: rec, wishlist });
      // Copy the cover into our storage in the background (as manual add does).
      (cover ? Promise.resolve(cover) : findAlbumArt({ artist: result.artist, album: result.title }))
        .then((url) => (url ? saveCover(rec.id, url) : null))
        .then((url) => { if (url) updateStore(rec.id, { album_art_url: url }); })
        .catch(() => {});
    } catch (e) {
      setError(errorMessage(e, 'Could not add this album.'));
    } finally {
      setBusy(false);
    }
  };

  const bought = async () => {
    if (!wished) return;
    setBusy(true);
    setError(null);
    try {
      await moveToCollection(wished.id);
      updateStore(wished.id, { is_wishlist: false });
      setDone({ kind: 'bought', record: wished, wishlist: false });
    } catch (e) {
      setError(errorMessage(e, 'Could not move this album.'));
    } finally {
      setBusy(false);
    }
  };

  const openAlbum = (id: string) => router.push(`/collection/${id}` as Href);

  return (
    <View style={styles.card}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <FlipCover uri={cover} size={112} tracks={tracks} loading={loadingTracks} />
          <View style={styles.headText}>
            <Text style={styles.title} numberOfLines={3}>{result.title}</Text>
            <Text style={styles.artist} numberOfLines={2}>{result.artist}</Text>
            {meta ? <Text style={styles.meta} numberOfLines={2}>{meta}</Text> : null}
            <View
              style={styles.listen}
              accessibilityRole="link"
              accessibilityLabel={`Listen to ${result.title} on Spotify (opens in a new tab)`}
              {...newTab(spotifyUrl(result.artist, result.title))}
            >
              <Ionicons name="play-circle-outline" size={18} color={colors.success} />
              <Text style={styles.listenText}>Listen on Spotify</Text>
            </View>
          </View>
        </View>

        {done ? (
          <View style={[styles.banner, done.wishlist ? styles.bannerGold : styles.bannerOk]}>
            <Ionicons name="checkmark-circle" size={22} color={done.wishlist ? colors.gold : colors.success} />
            <Text style={styles.bannerText}>
              {done.kind === 'bought' ? 'Moved to your collection. Enjoy!' : done.wishlist ? 'Added to your wish list' : 'Added to your collection'}
            </Text>
          </View>
        ) : (
          <>
            {wished ? (
              <View style={[styles.banner, styles.bannerGold]}>
                <Ionicons name="star" size={20} color={colors.gold} />
                <Text style={styles.bannerText}>On your wish list!</Text>
              </View>
            ) : null}
            {owned ? (
              <TouchableOpacity style={[styles.banner, styles.bannerOwn]} onPress={() => openAlbum(owned.id)} accessibilityRole="link">
                <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
                <View style={styles.flex}>
                  <Text style={styles.bannerText}>In your collection</Text>
                  <Text style={styles.bannerSub} numberOfLines={2}>
                    {samePressing
                      ? 'This exact pressing'
                      : `A different pressing${[owned.year, owned.label].some(Boolean) ? ` (yours: ${[owned.year, owned.label].filter(Boolean).join(' · ')})` : ''}`}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </>
        )}

        {myId ? <WhoHasIt artist={result.artist} album={result.title} ownerId={myId} linkable={false} /> : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}
      </ScrollView>

      <View style={styles.actions}>
        {done ? (
          <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => openAlbum(done.record.id)} accessibilityRole="button">
            <Text style={styles.btnSecondaryText}>View album</Text>
          </TouchableOpacity>
        ) : wished ? (
          <TouchableOpacity style={[styles.btn, styles.btnGold]} onPress={bought} disabled={busy} accessibilityRole="button">
            {busy ? <ActivityIndicator color={colors.onGold} /> : <Text style={styles.btnGoldText}>I bought it!</Text>}
          </TouchableOpacity>
        ) : owned ? null : (
          <View style={styles.addRow}>
            {(destination === 'wishlist' ? [true, false] : [false, true]).map((wish, i) => (
              <TouchableOpacity
                key={String(wish)}
                style={[styles.btn, styles.flex, i === 0 ? (wish ? styles.btnGold : styles.btnPrimary) : styles.btnSecondary]}
                onPress={() => add(wish)}
                disabled={busy}
                accessibilityRole="button"
              >
                <Text style={i === 0 ? (wish ? styles.btnGoldText : styles.btnPrimaryText) : styles.btnSecondaryText}>
                  {wish ? 'Add to wish list' : 'Add to collection'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <TouchableOpacity style={[styles.btn, styles.btnScan]} onPress={onScanNext} accessibilityRole="button">
          <Ionicons name="barcode-outline" size={20} color={colors.text} />
          <Text style={styles.btnScanText}>Scan next</Text>
        </TouchableOpacity>
        {!done ? (
          <TouchableOpacity style={styles.btnGhost} onPress={onSearch} accessibilityRole="button">
            <Text style={styles.btnGhostText}>Not the right album? Search instead</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    paddingTop: 18, paddingHorizontal: 18, paddingBottom: 14, maxHeight: '82%',
    borderTopWidth: 1, borderColor: colors.border, width: '100%', maxWidth: 560, alignSelf: 'center',
  },
  scroll: { gap: 10, paddingBottom: 6 },
  flex: { flex: 1 },
  head: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  headText: { flex: 1, gap: 3 },
  title: { ...type.heading },
  artist: { ...type.secondary, color: colors.text },
  meta: { ...type.caption },
  listen: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6, alignSelf: 'flex-start', textDecorationLine: 'none', ...webHover } as object,
  listenText: { color: colors.success, fontSize: 14, fontWeight: '700' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12 },
  bannerGold: { backgroundColor: colors.goldSoft },
  bannerOwn: { backgroundColor: colors.accentSoft, ...webHover },
  bannerOk: { backgroundColor: 'rgba(52,199,89,0.14)' },
  bannerText: { ...type.cardTitle },
  bannerSub: { ...type.secondary, marginTop: 1 },
  error: { color: colors.danger, fontSize: 14, textAlign: 'center' },
  notFound: { alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 8 },
  actions: { gap: 8, paddingTop: 10 },
  addRow: { flexDirection: 'row', gap: 8 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 16, ...webHover },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: { color: colors.onAccent, fontSize: 15, fontWeight: '700' },
  btnGold: { backgroundColor: colors.gold },
  btnGoldText: { color: colors.onGold, fontSize: 15, fontWeight: '800' },
  btnSecondary: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong },
  btnSecondaryText: { color: colors.text, fontSize: 15, fontWeight: '700' },
  btnScan: { backgroundColor: colors.cardRaised },
  btnScanText: { color: colors.text, fontSize: 15, fontWeight: '700' },
  btnGhost: { alignItems: 'center', paddingVertical: 6, ...webHover },
  btnGhostText: { color: colors.textSecondary, fontSize: 14 },
});
