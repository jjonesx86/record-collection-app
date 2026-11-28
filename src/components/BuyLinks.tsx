import React from 'react';
import { Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { buyLinks } from '../services/buyLinks';
import type { VinylRecord } from '../types';

function open(url: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
  else Linking.openURL(url);
}

/** Compact "Where to buy" row for a wish-list album: Amazon, Walmart, Discogs. */
export function BuyLinks({ record, theme = 'dark' }: {
  record: Pick<VinylRecord, 'artist' | 'album' | 'discogs_id'>;
  theme?: 'dark' | 'light';
}) {
  const dark = theme === 'dark';
  return (
    <View style={styles.wrap}>
      <Text style={[styles.heading, dark ? styles.headingDark : styles.headingLight]}>Buy:</Text>
      {buyLinks(record).map((l) => (
        <TouchableOpacity
          key={l.store}
          style={[styles.pill, dark ? styles.pillDark : styles.pillLight]}
          onPress={() => open(l.url)}
          activeOpacity={0.75}
          accessibilityRole="link"
          accessibilityLabel={`Buy ${record.album} on ${l.store} (opens in a new tab)`}
        >
          <Text style={[styles.store, dark ? styles.storeDark : styles.storeLight]}>{l.store}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14 },
  heading: { fontSize: 13, fontWeight: '600', marginRight: 2 },
  headingDark: { color: 'rgba(255,255,255,0.55)' },
  headingLight: { color: '#8E8E93' },
  pill: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: 14 },
  pillDark: { backgroundColor: 'rgba(255,255,255,0.12)' },
  pillLight: { backgroundColor: '#F0F7FF' },
  store: { fontSize: 13, fontWeight: '600' },
  storeDark: { color: '#fff' },
  storeLight: { color: '#007AFF' },
});
