import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import type { Track } from '../types';

/** Tracks grouped under "Side A" / "Side B" when positions are vinyl-style (A1, B2). */
export function TrackList({ tracks, compact }: { tracks: Track[]; compact?: boolean }) {
  const sides: { side: string | null; tracks: Track[] }[] = [];
  for (const t of tracks) {
    const side = /^[A-Z]\d+$/i.test(t.position) ? t.position[0].toUpperCase() : null;
    const last = sides[sides.length - 1];
    if (last && last.side === side) last.tracks.push(t);
    else sides.push({ side, tracks: [t] });
  }
  const showSides = sides.some((s) => s.side);
  const fs = compact ? 13 : 15;
  return (
    <View>
      {sides.map((g, gi) => (
        <View key={`${g.side}-${gi}`}>
          {showSides && g.side ? <Text style={[styles.side, compact && styles.sideCompact]}>Side {g.side}</Text> : null}
          {g.tracks.map((t, i) => (
            <View key={`${t.position}-${i}`} style={[styles.row, compact && styles.rowCompact]}>
              <Text style={[styles.pos, { fontSize: fs - 1 }]}>{t.position}</Text>
              <Text style={[styles.title, { fontSize: fs }]} numberOfLines={compact ? 1 : 2}>{t.title}</Text>
              {t.duration ? <Text style={[styles.dur, { fontSize: fs - 1 }]}>{t.duration}</Text> : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  side: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginTop: 12, marginBottom: 2 },
  sideCompact: { fontSize: 11, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowCompact: { paddingVertical: 4, gap: 8 },
  pos: { width: 28, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  title: { flex: 1, color: colors.text },
  dur: { color: colors.textMuted, fontVariant: ['tabular-nums'] },
});
