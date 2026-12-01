import React from 'react';
import { StyleSheet, Text, TextStyle } from 'react-native';
import { colors } from '../theme';

/** Vinyly's support mailbox (set up by the owner Dec 1, 2026). */
export const SUPPORT_EMAIL = 'support@vinyly.ai';
export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}`;

/** The support address as a mail link (react-native-web renders href as a real <a>). */
export function ContactLink({ style }: { style?: TextStyle }) {
  return (
    <Text style={[styles.link, style]} {...({ href: SUPPORT_MAILTO } as object)} accessibilityRole="link">
      {SUPPORT_EMAIL}
    </Text>
  );
}

const styles = StyleSheet.create({
  link: { color: colors.accent, textDecorationLine: 'underline' },
});
