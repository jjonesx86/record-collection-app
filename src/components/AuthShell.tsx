import React from 'react';
import {
  KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TextInputProps,
  TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Href, router } from 'expo-router';
import { CoverWall } from './CoverWall';
import { colors, radius } from '../theme';

/** The public collection shown by "See an example collection" (owner's choice). */
export const EXAMPLE_SLUG = 'jonesfamilycollection';

/**
 * Layout shared by sign-in, create account, forgot and reset password:
 * a slowly drifting wall of album covers from shared collections behind a
 * frosted card. Wide screens (≥ 900 px) put a short pitch beside the card;
 * phones show it under the card. `pitch` = show the pitch + example link.
 */
export function AuthShell({ children, pitch = false }: { children: React.ReactNode; pitch?: boolean }) {
  // Decide wide vs narrow after mounting: the page is pre-rendered without
  // knowing the screen width, and a different first render is a hydration
  // error (#418).
  const { width } = useWindowDimensions();
  const [wide, setWide] = React.useState(false);
  React.useEffect(() => setWide(width >= 900), [width]);
  return (
    <SafeAreaView style={styles.root}>
      <CoverWall />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.scroll, wide && styles.scrollWide]} keyboardShouldPersistTaps="handled">
          {wide && pitch ? (
            <View style={styles.brand}>
              <Text style={styles.brandHeadline}>Your records,{'\n'}all in one place.</Text>
              <Pitch />
            </View>
          ) : null}
          <View style={styles.column}>
            <View style={[styles.card, Platform.OS === 'web' && (styles.glass as object)]}>{children}</View>
            {!wide && pitch ? <Pitch compact /> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Pitch({ compact }: { compact?: boolean }) {
  const items: [keyof typeof Ionicons.glyphMap, string][] = [
    ['barcode-outline', 'Scan a barcode'],
    ['share-social-outline', 'Share your collection'],
    ['gift-outline', 'Keep a wish list'],
  ];
  return (
    <View style={[styles.pitch, compact && styles.pitchCompact]}>
      <View style={[styles.pitchRow, compact && styles.pitchRowCompact]}>
        {items.map(([icon, label]) => (
          <View key={label} style={[styles.pitchItem, compact && styles.pitchItemCompact]}>
            <Ionicons name={icon} size={compact ? 18 : 20} color={icon === 'gift-outline' ? colors.gold : colors.accent} />
            <Text style={[styles.pitchText, compact && styles.pitchTextCompact]}>{label}</Text>
          </View>
        ))}
      </View>
      <TouchableOpacity
        onPress={() => router.push(`/c?u=${EXAMPLE_SLUG}` as Href)}
        accessibilityRole="link"
        style={[styles.example, compact && { alignSelf: 'center' }]}
      >
        <Text style={styles.exampleText}>See an example collection →</Text>
      </TouchableOpacity>
    </View>
  );
}

/** Password box with a show/hide eye. */
export function PasswordField(props: TextInputProps & { style?: object }) {
  const [visible, setVisible] = React.useState(false);
  const { style, ...rest } = props;
  return (
    <View style={styles.pwWrap}>
      <TextInput {...rest} style={[style, styles.pwInput]} secureTextEntry={!visible} />
      <TouchableOpacity
        style={styles.pwEye}
        onPress={() => setVisible((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
      >
        <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 20 },
  scrollWide: { flexDirection: 'row', gap: 64, paddingHorizontal: 48 },
  column: { width: '100%', maxWidth: 420, gap: 18 },
  card: {
    backgroundColor: 'rgba(35,35,58,0.86)', borderRadius: 20, padding: 24,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 30, shadowOffset: { width: 0, height: 12 },
  },
  glass: { backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)' } as object,
  brand: { maxWidth: 380, gap: 28 },
  brandHeadline: { color: colors.text, fontSize: 40, lineHeight: 46, fontWeight: '800' },
  pitch: { gap: 16 },
  pitchCompact: { gap: 12 },
  pitchRow: { gap: 14 },
  pitchRowCompact: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 14 },
  pitchItem: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pitchItemCompact: { gap: 6 },
  pitchText: { color: colors.text, fontSize: 17, fontWeight: '600' },
  pitchTextCompact: { fontSize: 13, color: colors.textSecondary },
  example: { paddingVertical: 4 },
  exampleText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  pwWrap: { justifyContent: 'center' },
  pwInput: { paddingRight: 48 },
  pwEye: { position: 'absolute', right: 6, padding: 8 },
});
