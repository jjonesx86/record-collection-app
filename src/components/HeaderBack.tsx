import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Href, router, useNavigation } from 'expo-router';
import { colors, webHover } from '../theme';

/**
 * Header back chevron that always shows. The stack's own back button only
 * appears when there's history, and a reload (or a link opened directly)
 * starts with none, so the page had no way back. Goes back within its own
 * stack when it can, else to `fallback`.
 */
export function HeaderBack({ fallback }: { fallback: string }) {
  const navigation = useNavigation();
  // Only this stack's own history counts: router.canGoBack() also says yes
  // when the tab bar has history, which sent Add → Scan (reloaded) to Collection.
  const onPress = () => {
    if ((navigation.getState()?.index ?? 0) > 0) navigation.goBack();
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
