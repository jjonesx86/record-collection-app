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
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, column, radius, webHover, SAFE_BOTTOM } from '../src/theme';
import { EmptyState } from '../src/components/EmptyState';
import { errorMessage } from '../src/services/notify';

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
      .catch((e) => { setItems([]); setError(errorMessage(e, 'Could not load suggestions.')); });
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
      setError(errorMessage(e, 'Something went wrong.'));
    } finally {
      setBusy(null);
    }
  };

  const acceptAll = () => run('all', async () => {
    for (const s of visible) await accept(s);
  });

  if (items === null) {
    return (
      <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
        <View style={styles.centered}><ActivityIndicator color={colors.accent} /></View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.intro}>
          These look like your albums but aren't exact matches. Accepting fills in only the details that are empty —
          nothing you've entered is changed.
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {visible.length === 0 ? (
          <EmptyState
            icon="checkmark-done-outline"
            title="All caught up"
            message="There are no suggested album details to review right now."
          />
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
                    {s.fields.album_art_url && rec.album_art_url && s.fields.album_art_url !== rec.album_art_url ? (
                      // Yours → suggested, side by side.
                      <View style={styles.coverPair}>
                        <AlbumArtImage uri={rec.album_art_url} size={56} />
                        <Ionicons name="arrow-forward" size={14} color={colors.textMuted} />
                        <AlbumArtImage uri={s.fields.album_art_url} size={56} />
                      </View>
                    ) : (
                      <AlbumArtImage uri={s.fields.album_art_url ?? rec.album_art_url} size={64} />
                    )}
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
  container: { flex: 1, backgroundColor: colors.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { ...column(), padding: 16, paddingBottom: 40, gap: 12 },
  intro: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  error: { fontSize: 14, color: colors.danger },
  acceptAll: { backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center', ...webHover },
  acceptAllText: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: 12 },
  cardTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  coverPair: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardText: { flex: 1, gap: 2 },
  album: { fontSize: 16, fontWeight: '700', color: colors.text },
  artist: { fontSize: 14, color: colors.textSecondary },
  match: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  adds: { fontSize: 14, color: colors.text },
  actions: { flexDirection: 'row', gap: 10 },
  skip: { flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: 'center', borderWidth: 1, borderColor: colors.borderStrong, ...webHover },
  skipText: { fontSize: 15, color: colors.textSecondary, fontWeight: '600' },
  accept: { flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: 'center', backgroundColor: colors.accent, ...webHover },
  acceptText: { fontSize: 15, color: colors.onAccent, fontWeight: '700' },
});
