import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AlbumArtImage } from './AlbumArtImage';
import { TrackList } from './TrackList';
import { thumbUrl } from '../services/images';
import { colors, radius } from '../theme';
import type { FlipCoverProps } from './FlipCover.types';

/**
 * Album cover that flips over (like turning a record sleeve) to show the
 * tracklist on the back. Tap / click / Enter / Space toggles. With "reduce
 * motion" on, it cross-fades instead of rotating.
 */
export function FlipCover({ uri, size, style, tracks, loading, onFind, message }: FlipCoverProps) {
  const [flipped, setFlipped] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    setReduceMotion(mq.matches);
    const on = (e: MediaQueryListEvent) => setReduceMotion(e.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  useEffect(() => setFlipped(false), [uri]);

  const toggle = () => setFlipped((f) => !f);
  const rounded = radius.md;
  const face: React.CSSProperties = {
    position: 'absolute', inset: 0, borderRadius: rounded, overflow: 'hidden',
    backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden',
    transition: reduceMotion ? 'opacity 200ms ease' : undefined,
  };
  const bgThumb = thumbUrl(uri, 64);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={flipped}
      aria-label={flipped ? 'Show the album cover' : 'Show the tracklist'}
      onClick={toggle}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}
      style={{ width: size, height: size, perspective: 1400, cursor: 'pointer', outline: 'none', ...(style as object) }}
    >
      <div
        style={{
          position: 'relative', width: '100%', height: '100%', transformStyle: 'preserve-3d',
          transition: reduceMotion ? 'none' : 'transform 650ms cubic-bezier(.2,.75,.25,1)',
          transform: flipped && !reduceMotion ? 'rotateY(180deg)' : 'none',
        }}
      >
        {/* Front: the cover, with a small hint */}
        <div style={{ ...face, opacity: reduceMotion && flipped ? 0 : 1 }}>
          <AlbumArtImage uri={uri ?? undefined} size={size} style={{ borderRadius: rounded }} />
          <View style={styles.hint} pointerEvents="none">
            <Ionicons name="sync-outline" size={12} color="#fff" />
            <Text style={styles.hintText}>Tracklist</Text>
          </View>
        </div>

        {/* Back: the tracklist, like the back of a sleeve */}
        <div
          style={{
            ...face, background: colors.card,
            transform: reduceMotion ? 'none' : 'rotateY(180deg)',
            opacity: reduceMotion ? (flipped ? 1 : 0) : 1,
            pointerEvents: flipped ? 'auto' : 'none',
          }}
        >
          {bgThumb ? (
            <div style={{ position: 'absolute', inset: -30, backgroundImage: `url("${bgThumb}")`, backgroundSize: 'cover', filter: 'blur(30px)', opacity: 0.18 }} />
          ) : null}
          <View style={styles.back}>
            <View style={styles.backHeader}>
              <Text style={styles.backTitle}>TRACKLIST</Text>
              <Ionicons name="sync-outline" size={15} color={colors.textMuted} />
            </View>
            {tracks && tracks.length ? (
              <ScrollView style={styles.scroll} contentContainerStyle={{ paddingBottom: 8 }}>
                <TrackList tracks={tracks} compact />
              </ScrollView>
            ) : (
              <View style={styles.empty}>
                {loading ? (
                  <>
                    <ActivityIndicator color={colors.accent} />
                    <Text style={styles.emptyText}>Looking up tracklist…</Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="musical-notes-outline" size={30} color={colors.textMuted} />
                    <Text style={styles.emptyText}>
                      {tracks === undefined || tracks === null ? 'Tracklist not looked up yet' : 'No tracklist yet'}
                    </Text>
                    {message ? (
                      <Text style={[styles.message, message.isError && styles.messageError]}>{message.text}</Text>
                    ) : null}
                    {onFind ? (
                      <TouchableOpacity
                        style={styles.findBtn}
                        // Don't flip the cover back when pressing the button.
                        onPress={(e) => { (e as unknown as { stopPropagation?: () => void }).stopPropagation?.(); onFind(); }}
                        accessibilityRole="button"
                      >
                        <Ionicons name="search" size={15} color={colors.onAccent} />
                        <Text style={styles.findText}>Find tracklist</Text>
                      </TouchableOpacity>
                    ) : (
                      <Text style={styles.emptySub}>Not available for this album.</Text>
                    )}
                  </>
                )}
              </View>
            )}
          </View>
        </div>
      </div>
    </div>
  );
}

const styles = StyleSheet.create({
  hint: {
    position: 'absolute', right: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4,
  },
  hintText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  back: { flex: 1, padding: 14, height: '100%' },
  backHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  backTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: colors.textMuted },
  scroll: { flex: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
  emptyText: { color: colors.textSecondary, fontSize: 14, textAlign: 'center' },
  emptySub: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  message: { color: colors.success, fontSize: 12, textAlign: 'center' },
  messageError: { color: colors.danger },
  findBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, backgroundColor: colors.accent,
    borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 16,
  },
  findText: { color: colors.onAccent, fontWeight: '700', fontSize: 14 },
});
