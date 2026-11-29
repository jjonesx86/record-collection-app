import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BrowseState, SORT_LABELS, SortKey, ViewMode } from '../services/browse';

interface Props {
  state: BrowseState;
  onChange: (next: BrowseState) => void;
  mode: ViewMode;
  onModeChange: (mode: ViewMode) => void;
  genres: string[];
  decades: number[];
}

/** Sort, grid/list toggle, and genre/decade filter chips (dark theme). */
export function BrowseControls({ state, onChange, mode, onModeChange, genres, decades }: Props) {
  const [sortOpen, setSortOpen] = useState(false);
  const filtered = state.genre != null || state.decade != null;

  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        <TouchableOpacity
          style={styles.sortButton}
          onPress={() => setSortOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityLabel={`Sort: ${SORT_LABELS[state.sort]}`}
        >
          <Ionicons name="swap-vertical" size={15} color="#fff" />
          <Text style={styles.sortText}>{SORT_LABELS[state.sort]}</Text>
          <Ionicons name={sortOpen ? 'chevron-up' : 'chevron-down'} size={14} color="rgba(255,255,255,0.6)" />
        </TouchableOpacity>
        {filtered ? (
          <TouchableOpacity onPress={() => onChange({ ...state, genre: null, decade: null })} accessibilityRole="button">
            <Text style={styles.clear}>Clear filters</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.spacer} />
        <View style={styles.toggle}>
          {(['grid', 'list'] as const).map((m) => (
            <TouchableOpacity
              key={m}
              style={[styles.toggleBtn, mode === m && styles.toggleActive]}
              onPress={() => onModeChange(m)}
              accessibilityRole="button"
              accessibilityLabel={m === 'grid' ? 'Show as grid' : 'Show as list'}
              accessibilityState={{ selected: mode === m }}
            >
              <Ionicons name={m === 'grid' ? 'grid-outline' : 'list-outline'} size={17} color={mode === m ? '#1a1a2e' : '#fff'} />
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {sortOpen ? (
        <View style={styles.sortMenu}>
          {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
            <TouchableOpacity
              key={k}
              style={styles.sortOption}
              onPress={() => { onChange({ ...state, sort: k }); setSortOpen(false); }}
            >
              <Text style={[styles.sortOptionText, state.sort === k && styles.sortOptionActive]}>{SORT_LABELS[k]}</Text>
              {state.sort === k ? <Ionicons name="checkmark" size={16} color="#5BB8FF" /> : null}
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {genres.length > 1 || decades.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {genres.map((g) => (
            <Chip
              key={g}
              label={g}
              active={state.genre === g}
              onPress={() => onChange({ ...state, genre: state.genre === g ? null : g })}
            />
          ))}
          {genres.length && decades.length ? <View style={styles.divider} /> : null}
          {decades.map((d) => (
            <Chip
              key={d}
              label={`${d}s`}
              active={state.decade === d}
              onPress={() => onChange({ ...state, decade: state.decade === d ? null : d })}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 4, paddingBottom: 6, gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  sortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  sortText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  clear: { color: '#5BB8FF', fontSize: 13, fontWeight: '600' },
  spacer: { flex: 1 },
  toggle: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 18, padding: 3 },
  toggleBtn: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 15 },
  toggleActive: { backgroundColor: '#fff' },
  sortMenu: {
    marginHorizontal: 16,
    backgroundColor: '#23233a',
    borderRadius: 12,
    paddingVertical: 4,
  },
  sortOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 14 },
  sortOptionText: { color: 'rgba(255,255,255,0.85)', fontSize: 15 },
  sortOptionActive: { color: '#fff', fontWeight: '700' },
  chips: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  chipActive: { backgroundColor: '#5BB8FF', borderColor: '#5BB8FF' },
  chipText: { color: 'rgba(255,255,255,0.85)', fontSize: 13 },
  chipTextActive: { color: '#1a1a2e', fontWeight: '700' },
  divider: { width: 1, height: 20, backgroundColor: 'rgba(255,255,255,0.2)', marginHorizontal: 2 },
});
