/**
 * Read-only collection page, two ways in:
 *  - /c?u=<slug>: a public link (anyone, signed out too; RPC public_collection)
 *  - /c?id=<user id>: someone in your group, from inside the app (RPC
 *    member_collection; needs no public link).
 * The slug is a query parameter, not a path segment, because the site is a
 * static export: EAS Hosting only serves pages that were pre-rendered, so a
 * dynamic path like /c/<slug> 404s when opened directly from a shared link.
 * Viewable signed out (see isPublicPath in app/_layout.tsx). A collection is
 * shared when its user_profiles.url_slug is set (Settings → Collection
 * Profile → Public link).
 *
 * Layout: hero (cover mosaic, name, counts) → wish list first (gift ideas,
 * always shown in full) → collection with search, sort, filters, grid/list.
 * Tapping an album opens a read-only details sheet.
 */
import React, { useRef, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Stack, router, useLocalSearchParams, Href } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { cachedMemberCollection, cachedPublicCollection, fetchExampleCollection, fetchGiftClaims, fetchMemberCollection, fetchPublicCollection, fetchTracklist, getCurrentUser, GiftClaim, PublicCollection } from '../src/services/supabase';
import { GiftClaimBox } from '../src/components/GiftClaim';
import type { Track } from '../src/types';
import { useSearch } from '../src/hooks/useSearch';
import { SearchBar } from '../src/components/SearchBar';
import { RecordCard } from '../src/components/RecordCard';
import { CoverRow, GRID_GAP } from '../src/components/CoverGrid';
import { BrowseControls } from '../src/components/BrowseControls';
import { AlbumArtImage } from '../src/components/AlbumArtImage';
import {
  applyBrowse,
  buildRows,
  BrowseRow,
  BrowseState,
  decadeOptions,
  DEFAULT_BROWSE,
  genreOptions,
  gridColumns,
  ViewMode,
} from '../src/services/browse';
import { VinylRecord } from '../src/types';
import { Thumb } from '../src/components/Thumb';
import { BuyLinks, ListenLinks } from '../src/components/BuyLinks';
import { FlipCover } from '../src/components/FlipCover';
import { HeroGlow } from '../src/components/HeroGlow';
import { WhoHasIt } from '../src/components/WhoHasIt';
import { colors, type, SAFE_TOP } from '../src/theme';
import { Seo } from '../src/components/Seo';
import Head from 'expo-router/head';

type Status = 'loading' | 'ready' | 'not-found' | 'error';
type PageRow =
  | { type: 'hero'; key: string }
  | { type: 'wishIntro'; key: string; count: number }
  | { type: 'collectionIntro'; key: string; count: number }
  | { type: 'footer'; key: string }
  | BrowseRow<VinylRecord>;

const MAX_WIDTH = 1100;
const GOLD = '#F5A623';

/**
 * Collections aren't for search engines (people share them on purpose, by
 * link); the share preview still gets a title and picture.
 */
export default function CollectionPage() {
  return (
    <>
      <Seo title="A record collection on Vinyly" description="Browse this vinyl record collection and wish list on Vinyly." path="/c" noindex />
      <PublicCollectionScreen />
    </>
  );
}

function PublicCollectionScreen() {
  const params = useLocalSearchParams<{ u?: string; id?: string; a?: string }>();
  const [status, setStatus] = useState<Status>('loading');
  const [collection, setCollection] = useState<PublicCollection | null>(null);
  const [browse, setBrowse] = useState<BrowseState>(DEFAULT_BROWSE);
  const [mode, setMode] = useState<ViewMode>('grid');
  const [selected, setSelected] = useState<VinylRecord | null>(null);
  // Gift claims ("I'm getting this") on this person's wish list: only for
  // signed-in people in their group, and never on your own page.
  const [myId, setMyId] = useState<string | null>(null);
  const [claims, setClaims] = useState<Map<string, GiftClaim>>(new Map());
  // The album this page was opened for (?a=, from the Shop tab or Recent
  // Activity). Closing it goes back to where you came from instead of
  // leaving you on this collection's page.
  const openedFromLink = useRef<string | null>(null);
  const { width: windowWidth } = useWindowDimensions();
  // Opened from Explore inside the app → offer a way back. Decided in an effect:
  // the page is pre-rendered, so don't read navigation state during render.
  const [canGoBack, setCanGoBack] = useState(false);
  useEffect(() => { setCanGoBack(router.canGoBack()); }, []);
  const onBack = canGoBack ? () => router.back() : undefined;

  useEffect(() => {
    // Fall back to the raw URL: the page is pre-rendered without a query string.
    const query = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const slug = ((typeof params.u === 'string' ? params.u : '') || query?.get('u') || '').trim();
    const memberId = ((typeof params.id === 'string' ? params.id : '') || query?.get('id') || '').trim();
    if (!slug && !memberId) {
      setStatus('not-found');
      return;
    }
    let cancelled = false;
    // /c?u=example = the site owner's collection under whatever its link is called now.
    if (slug === 'example') {
      fetchExampleCollection()
        .then((ex) => {
          if (cancelled) return;
          if (ex?.slug) router.replace(`/c?u=${encodeURIComponent(ex.slug)}` as Href);
          else setStatus('not-found');
        })
        .catch(() => { if (!cancelled) setStatus('error'); });
      return () => { cancelled = true; };
    }
    // ?a=<album id> (from Explore's Recent Activity) opens that album's sheet.
    let albumId = typeof params.a === 'string' ? params.a : '';
    if (!albumId && typeof window !== 'undefined') {
      albumId = new URLSearchParams(window.location.search).get('a') ?? '';
    }
    const openAlbum = (c: PublicCollection | null) => {
      const rec = albumId && c ? c.records.find((r) => r.id === albumId) : undefined;
      if (rec) { setSelected(rec); openedFromLink.current = rec.id; albumId = ''; }
    };
    // Seen earlier in this tab? Show it now and refresh quietly.
    const cached = memberId ? cachedMemberCollection(memberId) : cachedPublicCollection(slug);
    if (cached) {
      setCollection(cached);
      setStatus('ready');
      openAlbum(cached);
    } else {
      setStatus('loading');
    }
    (memberId ? fetchMemberCollection(memberId) : fetchPublicCollection(slug))
      .then((c) => {
        if (cancelled) return;
        setCollection(c);
        setStatus(c ? 'ready' : 'not-found');
        openAlbum(c);
      })
      .catch(() => { if (!cancelled && !cached) setStatus('error'); });
    return () => { cancelled = true; };
  }, [params.u, params.id, params.a]);

  useEffect(() => { getCurrentUser().then((u) => setMyId(u?.id ?? null)).catch(() => {}); }, []);
  const canClaim = !!myId && !!collection && collection.ownerId !== myId;
  const loadClaims = () => {
    if (!canClaim) { setClaims(new Map()); return; }
    fetchGiftClaims().then((cs) => setClaims(new Map(cs.map((c) => [c.record_id, c])))).catch(() => {});
  };
  useEffect(loadClaims, [canClaim, collection?.ownerId]); // eslint-disable-line react-hooks/exhaustive-deps
  const giftBadges = useMemo(() => {
    const m = new Map<string, 'mine' | 'taken'>();
    claims.forEach((c, id) => m.set(id, c.claimer_id === myId ? 'mine' : 'taken'));
    return m;
  }, [claims, myId]);

  const all = collection?.records ?? [];
  const owned = useMemo(() => all.filter((r) => !r.is_wishlist), [all]);
  const wishlist = useMemo(
    () => applyBrowse(all.filter((r) => r.is_wishlist === true), { ...DEFAULT_BROWSE }),
    [all]
  );
  const { query, setQuery, results } = useSearch(owned);
  const shownOwned = useMemo(() => applyBrowse(results, browse), [results, browse]);
  const genres = useMemo(() => genreOptions(owned), [owned]);
  const decades = useMemo(() => decadeOptions(owned), [owned]);
  const artists = useMemo(() => new Set(owned.map((r) => r.artist.trim().toLowerCase())).size, [owned]);

  const contentWidth = Math.min(windowWidth, MAX_WIDTH);
  const columns = gridColumns(contentWidth - 32);
  const tileSize = Math.floor((contentWidth - 32 - GRID_GAP * (columns - 1)) / columns);

  const rows: PageRow[] = useMemo(() => {
    const out: PageRow[] = [{ type: 'hero', key: 'hero' }];
    if (wishlist.length) {
      out.push({ type: 'wishIntro', key: 'wish-intro', count: wishlist.length });
      out.push(...buildRows([{ title: 'Wish List', data: wishlist, wishlist: true }], 'grid', columns).filter((r) => r.type !== 'header'));
    }
    out.push({ type: 'collectionIntro', key: 'collection-intro', count: owned.length });
    out.push(...buildRows([{ title: 'Collection', data: shownOwned, wishlist: false }], mode, columns).filter((r) => r.type !== 'header'));
    out.push({ type: 'footer', key: 'footer' });
    return out;
  }, [wishlist, owned.length, shownOwned, mode, columns]);

  const title = collection ? `${collection.collectionName} · Vinyly` : 'Vinyly';

  if (status !== 'ready' || !collection) {
    return (
      <SafeAreaView style={styles.container}>
        <Stack.Screen options={{ title }} />
        <View style={styles.centered}>
          {status === 'loading' ? (
            <ActivityIndicator size="large" color="#5BB8FF" />
          ) : (
            <>
              <Ionicons name="disc-outline" size={48} color="rgba(255,255,255,0.3)" />
              <Text style={styles.messageTitle}>
                {status === 'not-found' ? 'Collection not found' : 'Something went wrong'}
              </Text>
              <Text style={styles.messageText}>
                {status === 'not-found'
                  ? "This link doesn't match a shared collection. It may have been renamed or made private, or its owner isn't in your group."
                  : "We couldn't load this collection. Please try again in a moment."}
              </Text>
              <Footer />
            </>
          )}
        </View>
        {onBack ? <BackButton onPress={onBack} /> : null}
      </SafeAreaView>
    );
  }

  const renderRow = ({ item: row }: { item: PageRow }) => {
    switch (row.type) {
      case 'hero':
        return (
          <Hero
            collection={collection}
            covers={all}
            width={contentWidth}
            albums={owned.length}
            artists={artists}
            wishlist={wishlist.length}
            onBack={onBack}
          />
        );
      case 'wishIntro':
        return (
          <View style={styles.sectionIntro}>
            <View style={styles.sectionTitleRow}>
              <Ionicons name="gift" size={20} color={GOLD} />
              <Text style={[styles.sectionTitle, { color: GOLD }]}>Wish List</Text>
              <Text style={styles.sectionCount}>{row.count}</Text>
            </View>
            <Text style={styles.sectionSub}>Looking for a gift? These are on the list.</Text>
          </View>
        );
      case 'collectionIntro':
        return (
          <View>
            <View style={[styles.sectionIntro, styles.collectionIntro]}>
              <View style={styles.sectionTitleRow}>
                <Ionicons name="disc" size={20} color="#fff" />
                <Text style={styles.sectionTitle}>Collection</Text>
                <Text style={styles.sectionCount}>{row.count}</Text>
              </View>
            </View>
            <SearchBar value={query} onChangeText={setQuery} placeholder="Search this collection…" />
            <BrowseControls
              state={browse}
              onChange={setBrowse}
              mode={mode}
              onModeChange={setMode}
              genres={genres}
              decades={decades}
            />
            {shownOwned.length === 0 ? (
              <Text style={styles.empty}>
                {query ? `No records matching "${query}"` : 'No records match these filters.'}
              </Text>
            ) : null}
          </View>
        );
      case 'footer':
        return <Footer />;
      case 'item':
        return <RecordCard record={row.item} onPress={() => setSelected(row.item)} />;
      case 'row':
        return (
          <CoverRow
            records={row.items}
            size={tileSize}
            onPress={setSelected}
            highlight={row.items[0]?.is_wishlist === true}
            badges={row.items[0]?.is_wishlist === true ? giftBadges : undefined}
          />
        );
      default:
        return null;
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={SAFE_TOP}>
      <Stack.Screen options={{ title }} />
      {/* The browser tab shows the collection's name once loaded (deeper Head wins). */}
      <Head><title>{title}</title></Head>
      <FlatList
        key={`${mode}-${columns}`}
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={renderRow}
        style={styles.list}
        contentContainerStyle={[styles.listContent, { maxWidth: MAX_WIDTH }]}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        windowSize={7}
      />
      <AlbumSheet
        record={selected}
        ownerId={collection.ownerId}
        gift={canClaim && myId ? { myId, ownerName: collection.collectionName, claims, onChanged: loadClaims } : undefined}
        onClose={() => {
          const fromLink = !!selected && selected.id === openedFromLink.current;
          openedFromLink.current = null;
          if (fromLink && router.canGoBack()) router.back();
          else setSelected(null);
        }}
        onNavigate={() => { openedFromLink.current = null; setSelected(null); }}
      />
    </SafeAreaView>
  );
}

/** Name, photo and counts over a dimmed mosaic of the collection's covers. */
function Hero({ collection, covers, width, albums, artists, wishlist, onBack }: {
  onBack?: () => void;
  collection: PublicCollection;
  covers: VinylRecord[];
  width: number;
  albums: number;
  artists: number;
  wishlist: number;
}) {
  const withArt = covers.filter((r) => r.album_art_url?.startsWith('https://'));
  const perRow = Math.max(4, Math.ceil(width / 110));
  const tile = width / perRow;
  const mosaic = withArt.slice(0, perRow * 2);
  return (
    <View style={styles.hero}>
      <View style={[styles.mosaic, { height: tile * 2 }]}>
        {mosaic.map((r) => (
          <Thumb key={r.id} uri={r.album_art_url} size={tile} style={{ width: tile, height: tile }} />
        ))}
        <View style={styles.mosaicShade} />
      </View>
      {onBack ? <BackButton onPress={onBack} /> : null}
      <View style={styles.heroBody}>
        {collection.profileImageUrl ? (
          <Thumb uri={collection.profileImageUrl} size={104} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder]}>
            <Ionicons name="disc" size={34} color="rgba(255,255,255,0.7)" />
          </View>
        )}
        <Text style={styles.heroName}>{collection.collectionName}</Text>
        <View style={styles.statsRow}>
          <Stat value={albums} label={albums === 1 ? 'album' : 'albums'} />
          <Stat value={artists} label={artists === 1 ? 'artist' : 'artists'} />
          {wishlist ? <Stat value={wishlist} label="on wish list" gold /> : null}
        </View>
      </View>
    </View>
  );
}

function Stat({ value, label, gold }: { value: number; label: string; gold?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, gold && { color: GOLD }]}>{value.toLocaleString()}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/**
 * One album from someone's collection, full screen and laid out like your own
 * album page (owner's request, Nov 2026: the old pop-up card was cramped):
 * cover over a soft glow, title, details, who else has it, then the one
 * action — "I'm getting this" for wish-list albums (people in their group)
 * — and the buy links.
 */
function AlbumSheet({ record, ownerId, gift, onClose, onNavigate }: {
  record: VinylRecord | null;
  ownerId: string;
  /** Set when you can claim gifts here (signed in, their group, not your page). */
  gift?: { myId: string; ownerName: string; claims: Map<string, GiftClaim>; onChanged: () => void };
  onClose: () => void;
  /** Leaving for another collection via a "who has it" chip (just close, no back). */
  onNavigate: () => void;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets(); // read here: the modal renders outside the safe-area provider
  const art = Math.min(width - 64, 340);
  const meta = record ? [record.year, record.label, record.genre].filter(Boolean).join(' · ') : '';
  // Tracklists aren't in the page data (they'd triple its size): load on open.
  const [tracks, setTracks] = useState<Track[] | null>(null);
  useEffect(() => {
    setTracks(null);
    if (!record) return;
    let cancelled = false;
    fetchTracklist(record.id)
      .then((t) => { if (!cancelled) setTracks(t); })
      .catch(() => { if (!cancelled) setTracks([]); });
    return () => { cancelled = true; };
  }, [record?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal visible={!!record} animationType="fade" onRequestClose={onClose}>
      {record ? (
        <View style={[styles.albumPage, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.albumTop}>
            <TouchableOpacity style={styles.albumBack} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="chevron-back" size={26} color={colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.albumScroll}>
            <View style={styles.albumHero}>
              <HeroGlow uri={record.album_art_url} />
              <View style={[styles.albumShadow, { width: art, height: art }]}>
                <FlipCover uri={record.album_art_url} size={art} tracks={tracks} loading={tracks === null} />
              </View>
            </View>
            <View style={styles.albumBody}>
              <Text style={styles.sheetAlbum}>{record.album}</Text>
              <Text style={styles.sheetArtist}>{record.artist}</Text>
              {meta ? <Text style={styles.sheetMeta}>{meta}</Text> : null}
              {/* Chips open another collection; close this view first. */}
              <WhoHasIt artist={record.artist} album={record.album} ownerId={ownerId} onNavigate={onNavigate} />
              {record.is_wishlist && gift ? (
                <GiftClaimBox recordId={record.id} ownerName={gift.ownerName} claim={gift.claims.get(record.id)} myId={gift.myId} onChanged={gift.onChanged} />
              ) : null}
              <ListenLinks artist={record.artist} album={record.album} />
              <BuyLinks record={record} theme="dark" />
            </View>
          </ScrollView>
        </View>
      ) : null}
    </Modal>
  );
}

function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.backButton} onPress={onPress} accessibilityRole="button" accessibilityLabel="Back to Explore">
      <Ionicons name="chevron-back" size={22} color="#fff" />
    </TouchableOpacity>
  );
}

function Footer() {
  const goHome = () => {
    if (typeof window !== 'undefined') window.location.href = '/';
    else router.replace('/' as Href);
  };
  return (
    <TouchableOpacity style={styles.footer} onPress={goHome} activeOpacity={0.7}>
      <Image source={require('../assets/logo-web.jpg')} style={styles.footerLogo} />
      <Text style={styles.footerText}>
        Shared with <Text style={styles.footerBrand}>Vinyly</Text> · Start your own collection
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a1a2e' },
  list: { flex: 1 },
  listContent: { width: '100%', alignSelf: 'center', paddingBottom: 24 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  messageTitle: { ...type.heading, marginTop: 8 },
  messageText: { fontSize: 15, lineHeight: 22, color: 'rgba(255,255,255,0.6)', textAlign: 'center', maxWidth: 360 },

  hero: { marginBottom: 8 },
  backButton: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mosaic: { flexDirection: 'row', flexWrap: 'wrap', overflow: 'hidden' },
  mosaicShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(26,26,46,0.72)' },
  heroBody: { alignItems: 'center', marginTop: -52, paddingHorizontal: 16 },
  avatar: { width: 104, height: 104, borderRadius: 52, borderWidth: 4, borderColor: '#1a1a2e' },
  avatarPlaceholder: { backgroundColor: '#2a2a44', alignItems: 'center', justifyContent: 'center' },
  heroName: { ...type.hero, marginTop: 12, textAlign: 'center' },
  statsRow: { flexDirection: 'row', gap: 28, marginTop: 14 },
  stat: { alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '700', color: '#fff' },
  statLabel: { fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 2 },

  sectionIntro: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 12 },
  collectionIntro: { paddingTop: 16, paddingBottom: 8 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { ...type.heading },
  sectionCount: { fontSize: 14, color: colors.textMuted, marginLeft: 2 },
  sectionSub: { marginTop: 4, fontSize: 14, color: 'rgba(255,255,255,0.6)' },
  empty: { color: '#888', textAlign: 'center', padding: 32, fontSize: 15 },

  footerLogo: { width: 22, height: 22, borderRadius: 6 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 28, paddingHorizontal: 16 },
  footerText: { fontSize: 13, color: 'rgba(255,255,255,0.45)', textAlign: 'center' },
  footerBrand: { color: '#5BB8FF', fontWeight: '600' },

  albumPage: { flex: 1, backgroundColor: colors.bg },
  albumTop: { height: 48, justifyContent: 'center', paddingHorizontal: 8, zIndex: 2 },
  albumBack: { padding: 6, alignSelf: 'flex-start' },
  albumScroll: { paddingBottom: 40 },
  albumHero: { alignItems: 'center', paddingTop: 8, paddingBottom: 28, overflow: 'hidden' },
  albumShadow: {
    borderRadius: 12, shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.45, shadowRadius: 24, elevation: 10,
  },
  albumBody: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 16, alignItems: 'center' },
  sheetAlbum: { ...type.hero, textAlign: 'center' },
  sheetArtist: { marginTop: 4, fontSize: 18, color: colors.textSecondary, textAlign: 'center' },
  sheetMeta: { marginTop: 8, fontSize: 14, color: colors.textMuted, textAlign: 'center' },
  tracks: { alignSelf: 'stretch', marginTop: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.15)', paddingTop: 8 },
  track: { flexDirection: 'row', gap: 10, paddingVertical: 5 },
  trackPos: { width: 34, fontSize: 13, color: 'rgba(255,255,255,0.45)' },
  trackTitle: { flex: 1, fontSize: 14, color: 'rgba(255,255,255,0.9)' },
});
