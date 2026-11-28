import React from 'react';
import { Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { buyLinks } from '../services/buyLinks';
import type { VinylRecord } from '../types';

// On web each button is a real <a target="_blank"> link (React Native Web
// renders a View with `href` as an anchor). Opening with window.open() from a
// tap handler behaved differently per site/browser: Discogs replaced the
// current page instead of opening a tab.
const webLink = (url: string) =>
  ({ href: url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } }) as object;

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
        Platform.OS === 'web' ? (
          <View
            key={l.store}
            style={[styles.pill, dark ? styles.pillDark : styles.pillLight]}
            accessibilityRole="link"
            accessibilityLabel={`Buy ${record.album} on ${l.store} (opens in a new tab)`}
            {...webLink(l.url)}
          >
            <Text style={[styles.store, dark ? styles.storeDark : styles.storeLight]}>{l.store}</Text>
          </View>
        ) : (
          <TouchableOpacity
            key={l.store}
            style={[styles.pill, dark ? styles.pillDark : styles.pillLight]}
            onPress={() => Linking.openURL(l.url)}
            activeOpacity={0.75}
            accessibilityRole="link"
            accessibilityLabel={`Buy ${record.album} on ${l.store}`}
          >
            <Text style={[styles.store, dark ? styles.storeDark : styles.storeLight]}>{l.store}</Text>
          </TouchableOpacity>
        )
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14 },
  heading: { fontSize: 13, fontWeight: '600', marginRight: 2 },
  headingDark: { color: 'rgba(255,255,255,0.55)' },
  headingLight: { color: '#8E8E93' },
  pill: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: 14, textDecorationLine: 'none' } as object,
  pillDark: { backgroundColor: 'rgba(255,255,255,0.12)' },
  pillLight: { backgroundColor: '#F0F7FF' },
  store: { fontSize: 13, fontWeight: '600' },
  storeDark: { color: '#fff' },
  storeLight: { color: '#007AFF' },
});
