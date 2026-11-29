import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AlbumArtImage } from './AlbumArtImage';
import { VinylRecord } from '../types';
import { colors } from '../theme';

export const GRID_GAP = 12;

interface TileProps {
  record: VinylRecord;
  size: number;
  onPress?: (record: VinylRecord) => void;
  /** Gold ring for wish-list items. */
  highlight?: boolean;
  /** Gift claimed by you ("You're getting it") or someone else in your group ("Taken"). */
  badge?: 'mine' | 'taken';
}

/** One album: square cover with title and artist underneath. */
export function CoverTile({ record, size, onPress, highlight, badge }: TileProps) {
  const body = (
    <>
      <View style={[styles.coverWrap, { width: size, height: size }, highlight && styles.coverHighlight]}>
        <AlbumArtImage uri={record.album_art_url} size={size} style={styles.cover} />
        {badge ? (
          <View style={[styles.badge, badge === 'mine' ? styles.badgeMine : styles.badgeTaken]}>
            <Ionicons name="gift" size={11} color={badge === 'mine' ? colors.onGold : colors.text} />
            <Text style={[styles.badgeText, badge === 'mine' && { color: colors.onGold }]}>{badge === 'mine' ? 'You’re getting it' : 'Taken'}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={1}>{record.album}</Text>
      <Text style={styles.artist} numberOfLines={1}>{record.artist}</Text>
    </>
  );
  if (!onPress) return <View style={{ width: size }}>{body}</View>;
  return (
    <Pressable
      // Desktop: lift slightly on hover; touch: dim while pressed.
      style={(state) => {
        const { pressed, hovered } = state as { pressed: boolean; hovered?: boolean };
        return [
          { width: size },
          ({ cursor: 'pointer', transition: 'transform 150ms ease-out' } as object),
          hovered && { transform: [{ translateY: -3 }] },
          pressed && { opacity: 0.75 },
        ];
      }}
      onPress={() => onPress(record)}
      accessibilityRole="button"
      accessibilityLabel={`${record.album} by ${record.artist}`}
    >
      {body}
    </Pressable>
  );
}

/** A row of tiles; the last row stays left-aligned. */
export function CoverRow({ records, size, onPress, highlight, badges }: {
  records: VinylRecord[];
  size: number;
  onPress?: (record: VinylRecord) => void;
  highlight?: boolean;
  badges?: Map<string, 'mine' | 'taken'>;
}) {
  return (
    <View style={styles.row}>
      {records.map((r) => (
        <CoverTile key={r.id} record={r} size={size} onPress={onPress} highlight={highlight} badge={badges?.get(r.id)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: GRID_GAP, paddingHorizontal: 16, marginBottom: 18 },
  coverWrap: {
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.placeholder,
  },
  coverHighlight: { borderWidth: 2, borderColor: colors.gold },
  badge: {
    position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999,
  },
  badgeMine: { backgroundColor: colors.gold },
  badgeTaken: { backgroundColor: colors.bgDeep },
  badgeText: { fontSize: 11, fontWeight: '800', color: colors.text },
  cover: { borderRadius: 0 },
  title: { marginTop: 8, fontSize: 14, fontWeight: '600', color: colors.text },
  artist: { marginTop: 2, fontSize: 13, color: colors.textSecondary },
});
