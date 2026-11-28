/**
 * Public, read-only collection page: vinyly.ai/c?u=<slug>.
 * The slug is a query parameter, not a path segment, because the site is a
 * static export: EAS Hosting only serves pages that were pre-rendered, so a
 * dynamic path like /c/<slug> 404s when opened directly from a shared link.
 * Viewable signed out (see isPublicPath in app/_layout.tsx). A
 * collection is shared when its user_profiles.url_slug is set (Settings →
 * Collection Profile → Public link).
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, router, useLocalSearchParams, Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { fetchPublicCollection, PublicCollection } from '../src/services/supabase';
import { useSearch } from '../src/hooks/useSearch';
import { SearchBar } from '../src/components/SearchBar';
import { RecordCard } from '../src/components/RecordCard';

type Status = 'loading' | 'ready' | 'not-found' | 'error';

export default function PublicCollectionScreen() {
  const params = useLocalSearchParams<{ u?: string }>();
  const [status, setStatus] = useState<Status>('loading');
  const [collection, setCollection] = useState<PublicCollection | null>(null);
  const { query, setQuery, results } = useSearch(collection?.records ?? []);

  useEffect(() => {
    // Fall back to the raw URL: the page is pre-rendered without a query string.
    let slug = typeof params.u === 'string' ? params.u : '';
    if (!slug && Platform.OS === 'web' && typeof window !== 'undefined') {
      slug = new URLSearchParams(window.location.search).get('u') ?? '';
    }
    slug = slug.trim();
    if (!slug) {
      setStatus('not-found');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    fetchPublicCollection(slug)
      .then((c) => {
        if (cancelled) return;
        setCollection(c);
        setStatus(c ? 'ready' : 'not-found');
      })
      .catch(() => { if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; };
  }, [params.u]);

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
                  ? "This link doesn't match a shared collection. It may have been renamed or made private."
                  : "We couldn't load this collection. Please try again in a moment."}
              </Text>
              <Footer />
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const owned = results.filter((r) => !r.is_wishlist);
  const wishlist = results.filter((r) => r.is_wishlist === true);
  const totalOwned = collection.records.filter((r) => !r.is_wishlist).length;
  const sections = [
    { title: 'Collection', data: owned, isWishlist: false },
    { title: 'Wish List', data: wishlist, isWishlist: true },
  ].filter((s) => s.data.length > 0);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Stack.Screen options={{ title }} />
      <View style={styles.header}>
        {collection.profileImageUrl ? (
          <Image source={{ uri: collection.profileImageUrl }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder]}>
            <Ionicons name="disc" size={26} color="rgba(255,255,255,0.6)" />
          </View>
        )}
        <View style={styles.headerText}>
          <Text style={styles.title} numberOfLines={2}>{collection.collectionName}</Text>
          <Text style={styles.subtitle}>
            {totalOwned} {totalOwned === 1 ? 'album' : 'albums'}
          </Text>
        </View>
      </View>

      <SearchBar value={query} onChangeText={setQuery} placeholder="Search this collection…" />

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <RecordCard record={item} />}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Ionicons
              name={section.isWishlist ? 'gift-outline' : 'disc-outline'}
              size={16}
              color={section.isWishlist ? '#F5A623' : '#ffffff'}
            />
            <Text style={[styles.sectionHeaderText, section.isWishlist && styles.sectionHeaderWishlist]}>
              {section.title}
            </Text>
            <Text style={styles.sectionCount}>{section.data.length}</Text>
          </View>
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {query ? `No records matching "${query}"` : 'No records here yet.'}
          </Text>
        }
        ListFooterComponent={<Footer />}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
      />
    </SafeAreaView>
  );
}

function Footer() {
  const goHome = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.href = '/';
    else router.replace('/' as Href);
  };
  return (
    <TouchableOpacity style={styles.footer} onPress={goHome} activeOpacity={0.7}>
      <Text style={styles.footerText}>
        Shared with <Text style={styles.footerBrand}>Vinyly</Text> · Start your own collection
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a1a2e' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  messageTitle: { fontSize: 20, fontWeight: '700', color: '#fff', marginTop: 8 },
  messageText: { fontSize: 15, lineHeight: 22, color: 'rgba(255,255,255,0.6)', textAlign: 'center', maxWidth: 360 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
  },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  avatarPlaceholder: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1, gap: 2 },
  title: { fontSize: 22, fontWeight: '700', color: '#fff' },
  subtitle: { fontSize: 14, color: 'rgba(255,255,255,0.55)' },
  list: { paddingBottom: 24 },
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
  sectionHeaderWishlist: { color: '#F5A623' },
  sectionCount: { fontSize: 13, color: 'rgba(255,255,255,0.4)' },
  empty: { color: '#888', textAlign: 'center', padding: 32, fontSize: 15 },
  footer: { alignItems: 'center', paddingVertical: 24, paddingHorizontal: 16 },
  footerText: { fontSize: 13, color: 'rgba(255,255,255,0.45)', textAlign: 'center' },
  footerBrand: { color: '#5BB8FF', fontWeight: '600' },
});
