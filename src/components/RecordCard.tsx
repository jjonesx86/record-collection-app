import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AlbumArtImage } from './AlbumArtImage';
import { VinylRecord } from '../types';
import { colors } from '../theme';

interface Props {
  record: VinylRecord;
  /** Omit for a read-only card (e.g. the public collection page). */
  onPress?: () => void;
}

export function RecordCard({ record, onPress }: Props) {
  const content = (
    <>
      <AlbumArtImage uri={record.album_art_url} size={56} />
      <View style={styles.info}>
        <Text style={styles.album} numberOfLines={1}>{record.album}</Text>
        <Text style={styles.artist} numberOfLines={1}>{record.artist}</Text>
        {record.genre ? (
          <Text style={styles.genre} numberOfLines={1}>{record.genre}</Text>
        ) : null}
      </View>
    </>
  );
  if (!onPress) return <View style={styles.container}>{content}</View>;
  return (
    <TouchableOpacity style={styles.container} onPress={onPress} activeOpacity={0.7}>
      {content}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.card,
    gap: 12,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  album: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  artist: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  genre: {
    fontSize: 12,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
