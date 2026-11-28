/**
 * Review suggested album details. The background enrich-records job fills
 * certain matches by itself; uncertain ones land here for the owner to
 * accept or skip. Accepting only fills fields that are still empty.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCollectionStore } from '../src/store/collectionStore';
import {
  acceptDetailSuggestion,
  dismissDetailSuggestion,
  fetchDetailSuggestions,
  DetailSuggestion,
} from '../src/services/supabase';
import { AlbumArtImage } from '../src/components/AlbumArtImage';

const FIELD_LABELS: Record<string, string> = { year: 'Year', label: 'Label', genre: 'Genre' };

export default function ReviewSuggestionsScreen() {
  const records = useCollectionStore((s) => s.records);
  const updateStoreRecord = useCollectionStore((s) => s.updateRecord);
  const [items, setItems] = useState<DetailSuggestion[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // record id, or 'all'
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchDetailSuggestions()
      .then(setItems)
      .catch((e) => { setItems([]); setError(e instanceof Error ? e.message : 'Could not load suggestions.'); });
  }, []);

  const byId = new Map(records.map((r) => [r.id, r]));
  const visible = (items ?? []).filter((s) => byId.has(s.recordId));

  const accept = useCallback(async (s: DetailSuggestion) => {
    const current = byId.get(s.recordId);
    if (!current) return;
    const updated = await acceptDetailSuggestion(s, current);
    updateStoreRecord(s.recordId, updated);
    setItems((prev) => (prev ?? []).filter((x) => x.recordId !== s.recordId));
  }, [byId, updateStoreRecord]);

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const acceptAll = () => run('all', async () => {
    for (const s of visible) await accept(s);
  });

  if (items === null) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <View style={styles.centered}><ActivityIndicator color="#007AFF" /></View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.intro}>
          These look like your albums but aren't exact matches. Accepting fills in only the details that are empty —
          nothing you've entered is changed.
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {visible.length === 0 ? (
          <Text style={styles.empty}>No suggestions to review. 🎉</Text>
        ) : (
          <>
            <TouchableOpacity
              style={[styles.acceptAll, busy !== null && styles.disabled]}
              onPress={acceptAll}
              disabled={busy !== null}
              activeOpacity={0.8}
            >
              <Text style={styles.acceptAllText}>
                {busy === 'all' ? 'Accepting…' : `Accept All (${visible.length})`}
              </Text>
            </TouchableOpacity>

            {visible.map((s) => {
              const rec = byId.get(s.recordId)!;
              const details = (['year', 'label', 'genre'] as const)
                .filter((k) => s.fields[k] != null)
                .map((k) => `${FIELD_LABELS[k]}: ${s.fields[k]}`);
              if (s.fields.album_art_url) details.push('Cover');
              return (
                <View key={s.recordId} style={styles.card}>
                  <View style={styles.cardTop}>
                    <AlbumArtImage uri={s.fields.album_art_url ?? rec.album_art_url} size={64} />
                    <View style={styles.cardText}>
                      <Text style={styles.album} numberOfLines={2}>{rec.album}</Text>
                      <Text style={styles.artist} numberOfLines={1}>{rec.artist}</Text>
                      <Text style={styles.match} numberOfLines={2}>
                        Found: {s.match.title}{s.match.artist ? ` — ${s.match.artist}` : ''}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.adds}>Adds {details.join(' · ')}</Text>
                  <View style={styles.actions}>
                    <TouchableOpacity
                      style={[styles.skip, busy !== null && styles.disabled]}
                      onPress={() => run(s.recordId, async () => {
                        await dismissDetailSuggestion(s.recordId);
                        setItems((prev) => (prev ?? []).filter((x) => x.recordId !== s.recordId));
                      })}
                      disabled={busy !== null}
                    >
                      <Text style={styles.skipText}>Skip</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.accept, busy !== null && styles.disabled]}
                      onPress={() => run(s.recordId, () => accept(s))}
                      disabled={busy !== null}
                    >
                      <Text style={styles.acceptText}>{busy === s.recordId ? 'Saving…' : 'Accept'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F2F2F7' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 16, paddingBottom: 40, gap: 12, maxWidth: 720, width: '100%', alignSelf: 'center' },
  intro: { fontSize: 14, lineHeight: 20, color: '#6D6D72' },
  error: { fontSize: 14, color: '#FF3B30' },
  empty: { fontSize: 16, color: '#6D6D72', textAlign: 'center', marginTop: 32 },
  acceptAll: { backgroundColor: '#007AFF', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  acceptAllText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, gap: 10 },
  cardTop: { flexDirection: 'row', gap: 12 },
  cardText: { flex: 1, gap: 2 },
  album: { fontSize: 16, fontWeight: '600', color: '#111' },
  artist: { fontSize: 14, color: '#6D6D72' },
  match: { fontSize: 13, color: '#8E8E93', marginTop: 2 },
  adds: { fontSize: 14, color: '#111' },
  actions: { flexDirection: 'row', gap: 10 },
  skip: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center', backgroundColor: '#F2F2F7' },
  skipText: { fontSize: 15, color: '#6D6D72', fontWeight: '600' },
  accept: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center', backgroundColor: '#34C759' },
  acceptText: { fontSize: 15, color: '#fff', fontWeight: '600' },
});
