import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Href, router } from 'expo-router';
import { fetchWhoHas, WhoHas } from '../services/supabase';
import { colors, radius, webHover } from '../theme';

/**
 * "Who has it": other family collections with the same album, as chips —
 * "Also in" (they own it) and "Wanted by" (on their wish list, gold).
 * Only shared collections (and your own) can appear; the database enforces it.
 * Renders nothing when there are none.
 */
export function WhoHasIt({ artist, album, ownerId, linkable = true, onNavigate }: {
  artist: string;
  album: string;
  /** The album's owner, left out of the list. */
  ownerId: string;
  /** Chips open that person's public page. */
  linkable?: boolean;
  /** Called before navigating (e.g. to close a pop-up). */
  onNavigate?: () => void;
}) {
  const [rows, setRows] = useState<WhoHas[]>([]);
  useEffect(() => {
    let cancelled = false;
    setRows([]);
    fetchWhoHas(artist, album, ownerId)
      .then((r) => { if (!cancelled) setRows(r); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [artist, album, ownerId]);

  const has = rows.filter((r) => !r.is_wishlist);
  const wants = rows.filter((r) => r.is_wishlist);
  if (!has.length && !wants.length) return null;

  const chip = (r: WhoHas, wish: boolean) => {
    const body = (
      <>
        <Ionicons name={wish ? 'gift' : 'disc'} size={12} color={wish ? colors.gold : colors.accent} />
        <Text style={[styles.chipText, wish && { color: colors.gold }]} numberOfLines={1}>{r.collection_name}</Text>
      </>
    );
    if (!linkable || !r.slug) return <View key={`${r.user_id}${wish}`} style={[styles.chip, wish && styles.chipWish]}>{body}</View>;
    return (
      <TouchableOpacity
        key={`${r.user_id}${wish}`}
        style={[styles.chip, wish && styles.chipWish]}
        onPress={() => { onNavigate?.(); router.push(`/c?u=${encodeURIComponent(r.slug as string)}` as Href); }}
        accessibilityRole="link"
        accessibilityLabel={`${wish ? 'Wanted by' : 'Also in'} ${r.collection_name}`}
      >
        {body}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.wrap}>
      {has.length ? (
        <View style={styles.row}>
          <Text style={styles.label}>Also in</Text>
          {has.map((r) => chip(r, false))}
        </View>
      ) : null}
      {wants.length ? (
        <View style={styles.row}>
          <Text style={styles.label}>Wanted by</Text>
          {wants.map((r) => chip(r, true))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 14, gap: 6, alignItems: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 },
  label: { color: colors.textMuted, fontSize: 13, fontWeight: '600', marginRight: 2 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 220,
    backgroundColor: colors.accentSoft, borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 10, ...webHover,
  },
  chipWish: { backgroundColor: colors.goldSoft },
  chipText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
});
