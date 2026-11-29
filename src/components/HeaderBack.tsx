import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Href, router, useNavigation } from 'expo-router';
import { colors, webHover } from '../theme';

/**
 * Header back chevron that always shows. The stack's own back button only
 * appears when there's history, and a reload (or a link opened directly)
 * starts with none, so the page had no way back. Goes to `?from=` when the
 * page was opened from another tab, else back within its own stack, else to
 * `fallback`.
 */
export function HeaderBack({ fallback }: { fallback: string }) {
  const navigation = useNavigation();
  const onPress = () => {
    const state = navigation.getState();
    const stackHasHistory = (state?.index ?? 0) > 0;
    // The ?from= of the screen showing now, read from the stack itself: the
    // search-param hooks kept a stale value in the header after a tab switch.
    const from = (state?.routes?.[state.index ?? 0]?.params as { from?: unknown } | undefined)?.from;
    // Opened from another tab (e.g. the Shop tab's scan button adds
    // ?from=/shopping): go back there, and reset this stack so the screen
    // (and the camera) closes.
    if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')) {
      // Reset this stack to its first screen (e.g. the Add page), so the tab
      // shows that next time, not this screen.
      const first = navigation.getState()?.routeNames?.[0];
      if (first) navigation.reset({ index: 0, routes: [{ name: first as never }] });
      router.navigate(from as Href);
      return;
    }
    // Only this stack's own history counts: router.canGoBack() also says yes
    // when the tab bar has history, which sent Add → Scan (reloaded) to Collection.
    if (stackHasHistory) navigation.goBack();
    else router.replace(fallback as Href);
  };
  return (
    <TouchableOpacity
      onPress={onPress}
      style={styles.btn}
      accessibilityRole="button"
      accessibilityLabel="Back"
    >
      <Ionicons name="chevron-back" size={26} color={colors.text} />
    </TouchableOpacity>
  );
}

/** Stack screen options: always show HeaderBack (and hide the stack's own). */
export const backTo = (fallback: string) => ({
  headerBackVisible: false,
  headerLeft: () => <HeaderBack fallback={fallback} />,
});

const styles = StyleSheet.create({
  btn: { paddingHorizontal: 8, paddingVertical: 6, marginLeft: -4, ...webHover },
});
