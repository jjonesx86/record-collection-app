import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { buyLinks } from '../services/buyLinks';
import { listenLinks } from '../services/listenLinks';
import type { VinylRecord } from '../types';

// Each button is a real <a target="_blank"> link (React Native Web
// renders a View with `href` as an anchor). Opening with window.open() from a
// tap handler behaved differently per site/browser: Discogs replaced the
// current page instead of opening a tab.
const webLink = (url: string) =>
  ({ href: url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } }) as object;

type Theme = 'dark' | 'light';

/** One labelled row of link pills ("Buy: Easy Street · Amazon · Discogs"). */
function LinkPills({ label, links, theme, align = 'center' }: {
  label: string;
  links: { name: string; url: string; a11y: string }[];
  theme: Theme;
  align?: 'center' | 'left';
}) {
  const dark = theme === 'dark';
  return (
    <View style={[styles.wrap, align === 'left' && styles.wrapLeft]}>
      <Text style={[styles.heading, dark ? styles.headingDark : styles.headingLight]}>{label}</Text>
      {links.map((l) => (
        <View
          key={l.name}
          style={[styles.pill, dark ? styles.pillDark : styles.pillLight]}
          accessibilityRole="link"
          accessibilityLabel={l.a11y}
          {...webLink(l.url)}
        >
          <Text style={[styles.store, dark ? styles.storeDark : styles.storeLight]}>{l.name}</Text>
        </View>
      ))}
    </View>
  );
}

/** "Buy:" Easy Street, Amazon, Discogs — on every album (wish list or not). */
export function BuyLinks({ record, theme = 'dark', align }: {
  record: Pick<VinylRecord, 'artist' | 'album' | 'discogs_id'>;
  theme?: Theme;
  align?: 'center' | 'left';
}) {
  return (
    <LinkPills label="Buy:" theme={theme} align={align}
      links={buyLinks(record).map((l) => ({ name: l.store, url: l.url, a11y: `Buy ${record.album} on ${l.store} (opens in a new tab)` }))} />
  );
}

/** "Listen:" Spotify, Apple Music (search links; see listenLinks.ts). */
export function ListenLinks({ artist, album, theme = 'dark', align }: {
  artist: string;
  album: string;
  theme?: Theme;
  align?: 'center' | 'left';
}) {
  return (
    <LinkPills label="Listen:" theme={theme} align={align}
      links={listenLinks(artist, album).map((l) => ({ name: l.service, url: l.url, a11y: `Listen to ${album} on ${l.service} (opens in a new tab)` }))} />
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14 },
  wrapLeft: { justifyContent: 'flex-start', marginTop: 8 },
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
