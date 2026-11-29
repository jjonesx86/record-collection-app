import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useCollection } from '../../src/hooks/useCollection';
import { useCollectionStore } from '../../src/store/collectionStore';
import { useSearch } from '../../src/hooks/useSearch';
import { SearchBar } from '../../src/components/SearchBar';
import { RecordCard } from '../../src/components/RecordCard';
import { CoverRow, GRID_GAP } from '../../src/components/CoverGrid';
import { BrowseControls } from '../../src/components/BrowseControls';
import {
  applyBrowse,
  buildRows,
  BrowseRow,
  BrowseState,
  decadeOptions,
  DEFAULT_BROWSE,
  genreOptions,
  gridColumns,
} from '../../src/services/browse';
import { VinylRecord } from '../../src/types';
import { Thumb } from '../../src/components/Thumb';
import { colors, column, MAX_WIDTH_WIDE, type, SAFE_TOP } from '../../src/theme';
import { EmptyState } from '../../src/components/EmptyState';

export default function HomeScreen() {
  const { records, isLoading, error, refresh } = useCollection();
  const { query, setQuery, results } = useSearch(records);
  const collectionName = useCollectionStore((s) => s.collectionName);
  const profileImageUri = useCollectionStore((s) => s.profileImageUri);

  const handlePress = useCallback((record: VinylRecord) => {
    router.push(`/collection/${record.id}`);
  }, []);

  const viewMode = useCollectionStore((s) => s.viewMode);
  const setViewMode = useCollectionStore((s) => s.setViewMode);
  const [browse, setBrowse] = useState<BrowseState>(DEFAULT_BROWSE);
  const { width: windowWidth } = useWindowDimensions();
  // Same readable width as the public page on desktop.
  const width = Math.min(windowWidth, MAX_WIDTH_WIDE);
  const columns = gridColumns(width - 32);
  const tileSize = Math.floor((width - 32 - GRID_GAP * (columns - 1)) / columns);

  const genres = useMemo(() => genreOptions(records), [records]);
  const decades = useMemo(() => decadeOptions(records), [records]);

  // Search first (natural-language aware), then the sort/genre/decade controls.
  const shown = useMemo(() => applyBrowse(results, browse), [results, browse]);
  const collectionResults = shown.filter((r) => !r.is_wishlist);
  const wishlistResults = shown.filter((r) => r.is_wishlist === true);

  const rows = useMemo(
    () => buildRows(
      [
        { title: 'Wish List', data: wishlistResults, wishlist: true },
        { title: 'My Collection', data: collectionResults, wishlist: false },
      ],
      viewMode,
      columns
    ),
    [wishlistResults, collectionResults, viewMode, columns]
  );

  const filtersOn = browse.genre != null || browse.decade != null;
  const isEmpty = !isLoading && collectionResults.length === 0 && wishlistResults.length === 0;

  const renderRow = ({ item: row }: { item: BrowseRow<VinylRecord> }) => {
    if (row.type === 'header') {
      return (
        <View style={styles.sectionHeader}>
          <Ionicons
            name={row.wishlist ? 'gift-outline' : 'disc-outline'}
            size={17}
            color={row.wishlist ? colors.gold : colors.text}
          />
          <Text style={[styles.sectionHeaderText, row.wishlist && styles.sectionHeaderWishlist]}>{row.title}</Text>
          <Text style={styles.sectionCount}>{row.count}</Text>
        </View>
      );
    }
    if (row.type === 'item') return <RecordCard record={row.item} onPress={() => handlePress(row.item)} />;
    const wishlist = row.items[0]?.is_wishlist === true;
    return <CoverRow records={row.items} size={tileSize} onPress={handlePress} highlight={wishlist} />;
  };

  return (
    <SafeAreaView style={styles.container} edges={SAFE_TOP}>
      <View style={styles.column}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.push('/account')} activeOpacity={0.8}>
          {profileImageUri ? (
            <Thumb uri={profileImageUri} size={38} style={styles.profileBubble} />
          ) : (
            <View style={styles.profileBubblePlaceholder}>
              <Ionicons name="person" size={20} color="rgba(255,255,255,0.6)" />
            </View>
          )}
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>{collectionName}</Text>
        <TouchableOpacity
          onPress={() => router.push('/stats')}
          style={styles.statsButton}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Collection stats"
        >
          <Ionicons name="stats-chart" size={20} color="#ffffff" />
        </TouchableOpacity>
      </View>

      <SearchBar value={query} onChangeText={setQuery} autoFocus={false} />
      {records.length > 0 ? (
        <BrowseControls
          state={browse}
          onChange={setBrowse}
          mode={viewMode}
          onModeChange={setViewMode}
          genres={genres}
          decades={decades}
        />
      ) : null}

      {error && records.length > 0 && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>Couldn't refresh ({error}). Showing your saved copy.</Text>
        </View>
      )}

      {isLoading && records.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : error && records.length === 0 ? (
        <View style={styles.centered}>
          <EmptyState icon="cloud-offline-outline" title="Couldn't load your collection" message={error} actionLabel="Try again" onAction={refresh} />
        </View>
      ) : isEmpty ? (
        <View style={styles.centered}>
          {query ? (
            <EmptyState icon="search-outline" title={`No albums match "${query}"`} message="Try a shorter search, or check the spelling." />
          ) : filtersOn ? (
            <EmptyState icon="funnel-outline" title="No albums match these filters" actionLabel="Clear filters" onAction={() => setBrowse({ ...browse, genre: null, decade: null })} />
          ) : (
            <EmptyState icon="disc-outline" title="No albums yet" message="Scan a barcode or search to add your first record." actionLabel="Add an album" onAction={() => router.push('/add' as never)} />
          )}
        </View>
      ) : (
        <FlatList
          // Re-mount when the column count changes so rows re-flow cleanly.
          key={`${viewMode}-${columns}`}
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={renderRow}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          refreshControl={
            <RefreshControl refreshing={isLoading} onRefresh={refresh} tintColor="#5BB8FF" />
          }
          contentContainerStyle={styles.list}
          initialNumToRender={12}
          windowSize={7}
        />
      )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  column: { ...column(MAX_WIDTH_WIDE), flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: '#1a1a2e',
  },
  profileBubble: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  profileBubblePlaceholder: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...type.heading,
    flex: 1,
  },
  errorBanner: {
    backgroundColor: '#FFF3CD',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  errorText: {
    color: '#856404',
    fontSize: 13,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyText: {
    fontSize: 16,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  // Same headings as the public page: title case, count beside the title.
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 10,
  },
  sectionHeaderText: {
    ...type.heading,
  },
  sectionHeaderWishlist: {
    color: colors.gold,
  },
  sectionCount: {
    fontSize: 14,
    color: colors.textMuted,
    marginLeft: 2,
  },
  list: {
    paddingBottom: 24,
  },
});
