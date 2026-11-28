import React from 'react';
import { Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { buyLinks } from '../services/buyLinks';
import type { VinylRecord } from '../types';

function open(url: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
  else Linking.openURL(url);
}

/** "Where to buy" buttons for a wish-list album (Amazon, Discogs, Target). */
export function BuyLinks({ record, theme = 'dark' }: {
  record: Pick<VinylRecord, 'artist' | 'album' | 'discogs_id'>;
  theme?: 'dark' | 'light';
}) {
  const dark = theme === 'dark';
  return (
    <View style={styles.wrap}>
      <Text style={[styles.heading, dark ? styles.headingDark : styles.headingLight]}>WHERE TO BUY</Text>
      <View style={styles.row}>
        {buyLinks(record).map((l) => (
          <TouchableOpacity
            key={l.store}
            style={[styles.button, dark ? styles.buttonDark : styles.buttonLight]}
            onPress={() => open(l.url)}
            activeOpacity={0.75}
            accessibilityRole="link"
            accessibilityLabel={`Buy ${record.album} on ${l.store} (opens in a new tab)`}
          >
            <View style={styles.storeRow}>
              <Text style={[styles.store, dark ? styles.storeDark : styles.storeLight]}>{l.store}</Text>
              <Ionicons name="open-outline" size={12} color={dark ? 'rgba(255,255,255,0.6)' : '#8E8E93'} />
            </View>
            <Text style={[styles.note, dark ? styles.noteDark : styles.noteLight]} numberOfLines={2}>{l.note}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', marginTop: 18 },
  heading: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, marginBottom: 8 },
  headingDark: { color: 'rgba(255,255,255,0.55)' },
  headingLight: { color: '#8E8E93' },
  row: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 10, minHeight: 58 },
  buttonDark: { backgroundColor: 'rgba(255,255,255,0.1)' },
  buttonLight: { backgroundColor: '#F0F7FF' },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  store: { fontSize: 15, fontWeight: '700' },
  storeDark: { color: '#fff' },
  storeLight: { color: '#007AFF' },
  note: { fontSize: 11, marginTop: 3 },
  noteDark: { color: 'rgba(255,255,255,0.6)' },
  noteLight: { color: '#6E6E73' },
});
