/**
 * Collection stats, linked from the Collection header. Everything is computed
 * on the device from the records already loaded (src/services/stats.ts).
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCollection } from '../src/hooks/useCollection';
import { computeStats, CountRow } from '../src/services/stats';
import { SAFE_BOTTOM } from '../src/theme';

// Single-series bars: one hue (validated for the dark surface below), values
// labelled in text colours, not the bar colour.
const BAR = '#338ced';
const SURFACE = '#1a1a2e';
const CARD = '#23233a';
const TEXT = '#ffffff';
const TEXT_MUTED = 'rgba(255,255,255,0.6)';
const TRACK = 'rgba(255,255,255,0.08)';

export default function StatsScreen() {
  const { records } = useCollection();
  const stats = useMemo(() => computeStats(records), [records]);

  if (stats.albums === 0) {
    return (
      <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Add some albums to your collection to see stats.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.tiles}>
          <Tile value={stats.albums} label="Albums" />
          <Tile value={stats.artists} label="Artists" />
          <Tile value={stats.genres} label="Genres" />
          <Tile value={stats.labels} label="Labels" />
          <Tile value={stats.wishlist} label="On wish list" />
        </View>

        <BarList title="By genre" rows={stats.byGenre} total={stats.albums} showShare />

        {stats.byDecade.length > 0 ? (
          <BarList
            title="By decade released"
            rows={stats.byDecade}
            total={stats.albums - stats.missingYear}
            note={stats.missingYear > 0
              ? `${stats.missingYear} of ${stats.albums} albums have no release year, so they aren't counted here.`
              : undefined}
          />
        ) : null}

        {stats.topArtists.length > 0 ? (
          <BarList title="Most collected artists" rows={stats.topArtists} total={stats.albums} />
        ) : null}

        {stats.topLabels.length > 0 ? (
          <BarList title="Top record labels" rows={stats.topLabels} total={stats.albums} />
        ) : null}

        <Text style={styles.sectionTitle}>Fun facts</Text>
        <View style={styles.card}>
          {stats.facts.map((f, i) => (
            <View key={f.label} style={[styles.factRow, i > 0 && styles.factDivider]}>
              <Text style={styles.factLabel}>{f.label}</Text>
              <View style={styles.factValueCol}>
                <Text style={styles.factValue}>{f.value}</Text>
                {f.detail ? <Text style={styles.factDetail} numberOfLines={2}>{f.detail}</Text> : null}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileValue}>{value.toLocaleString()}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

function BarList({ title, rows, total, showShare, note }: {
  title: string;
  rows: CountRow[];
  total: number;
  showShare?: boolean;
  note?: string;
}) {
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.card}>
        {rows.map((r) => {
          const share = total > 0 ? Math.round((r.count / total) * 100) : 0;
          return (
            <View
              key={r.label}
              style={styles.barRow}
              accessible
              accessibilityLabel={`${r.label}: ${r.count}${showShare ? `, ${share} percent` : ''}`}
            >
              <View style={styles.barLabels}>
                <Text style={styles.barLabel} numberOfLines={1}>{r.label}</Text>
                <Text style={styles.barValue}>
                  {r.count.toLocaleString()}
                  {showShare ? <Text style={styles.barShare}>  {share}%</Text> : null}
                </Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.bar, { width: `${Math.max((r.count / max) * 100, 2)}%` }]} />
              </View>
            </View>
          );
        })}
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SURFACE },
  scroll: { padding: 16, paddingBottom: 40, maxWidth: 720, width: '100%', alignSelf: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyText: { color: TEXT_MUTED, fontSize: 16, textAlign: 'center' },

  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 96,
    backgroundColor: CARD,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  tileValue: { fontSize: 28, fontWeight: '700', color: TEXT },
  tileLabel: { fontSize: 13, color: TEXT_MUTED, marginTop: 2 },

  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: TEXT_MUTED,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 28,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: { backgroundColor: CARD, borderRadius: 12, paddingVertical: 6 },
  note: { fontSize: 12, color: TEXT_MUTED, marginTop: 6, marginLeft: 4, lineHeight: 17 },

  barRow: { paddingHorizontal: 14, paddingVertical: 8, gap: 6 },
  barLabels: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  barLabel: { flex: 1, fontSize: 15, color: TEXT },
  barValue: { fontSize: 15, color: TEXT, fontWeight: '600' },
  barShare: { fontSize: 13, color: TEXT_MUTED, fontWeight: '400' },
  track: { height: 8, borderRadius: 4, backgroundColor: TRACK, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4, backgroundColor: BAR },

  factRow: { flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 12, gap: 12 },
  factDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.1)' },
  factLabel: { flex: 1, fontSize: 15, color: TEXT_MUTED },
  factValueCol: { flex: 1.3, alignItems: 'flex-end' },
  factValue: { fontSize: 15, fontWeight: '600', color: TEXT, textAlign: 'right' },
  factDetail: { fontSize: 12, color: TEXT_MUTED, textAlign: 'right', marginTop: 2 },
});
