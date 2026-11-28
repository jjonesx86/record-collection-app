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
import { Ionicons } from '@expo/vector-icons';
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
import { thumbUrl } from '../../src/services/images';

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
  const { width } = useWindowDimensions();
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
            size={16}
            color={row.wishlist ? '#F5A623' : '#ffffff'}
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
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.push('/account')} activeOpacity={0.8}>
          {profileImageUri ? (
            <Image source={{ uri: thumbUrl(profileImageUri, 38) }} style={styles.profileBubble} />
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

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error} — showing cached data</Text>
        </View>
      )}

      {isLoading && records.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#5BB8FF" />
        </View>
      ) : isEmpty ? (
        <View style={styles.centered}>
          <Text style={styles.emptyText}>
            {query
              ? `No records matching "${query}"`
              : filtersOn
                ? 'No records match these filters.'
                : 'No records yet. Tap + to add one!'}
          </Text>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a2e',
  },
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
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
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
    color: '#888',
    textAlign: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionHeaderText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    flex: 1,
  },
  sectionHeaderWishlist: {
    color: '#F5A623',
  },
  sectionCount: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.4)',
    fontWeight: '600',
  },
  list: {
    paddingBottom: 24,
  },
});
