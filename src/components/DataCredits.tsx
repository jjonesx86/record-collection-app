import React from 'react';
import { StyleSheet, Text, TextStyle } from 'react-native';
import { colors } from '../theme';

/**
 * Credit for the album data sources, plus the not-affiliated notice the
 * Discogs API terms ask apps to show. Used in the landing page footer and
 * Settings → About; the Terms page has the long version.
 */
export const DISCOGS_NOTICE =
  'This application uses Discogs’ API but is not affiliated with, sponsored or endorsed by Discogs. ' +
  '“Discogs” is a trademark of Zink Media, LLC.';

const SOURCES: [string, string][] = [
  ['Discogs', 'https://www.discogs.com'],
  ['MusicBrainz', 'https://musicbrainz.org'],
  ['Cover Art Archive', 'https://coverartarchive.org'],
];

/** "Album data from Discogs, MusicBrainz and Cover Art Archive." with links. */
export function DataCredits({ style, center }: { style?: TextStyle; center?: boolean }) {
  return (
    <>
      <Text style={[styles.text, center && styles.center, style]}>
        Album information and covers from{' '}
        {SOURCES.map(([name, url], i) => (
          <React.Fragment key={name}>
            <Text
              style={styles.link}
              // react-native-web renders href as a real <a> link.
              {...({ href: url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as object)}
              accessibilityRole="link"
            >
              {name}
            </Text>
            {i < SOURCES.length - 2 ? ', ' : i === SOURCES.length - 2 ? ' and ' : '.'}
          </React.Fragment>
        ))}
      </Text>
      <Text style={[styles.text, styles.notice, center && styles.center, style]}>{DISCOGS_NOTICE}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 12, lineHeight: 18, color: colors.textMuted },
  notice: { fontSize: 11, lineHeight: 16, marginTop: 4 },
  center: { textAlign: 'center', alignSelf: 'center', maxWidth: 560 },
  link: { color: colors.textSecondary, textDecorationLine: 'underline' },
});
