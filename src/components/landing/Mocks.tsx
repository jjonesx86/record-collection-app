/**
 * Small pictures of the app for the landing page (app/index.tsx), drawn
 * with the app's own colours and shapes (no screenshots to keep up to date).
 * They pre-render with colour swatches and sample titles; once the page has
 * loaded, real covers (and titles) from the site owner's public collection
 * (RPC example_collection, via <ExampleAlbums.Provider>) fade in. Cover
 * number n = that collection's nth album. The people are made up.
 */
import React, { useContext, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, type } from '../../theme';
import type { ExampleAlbum } from '../../services/supabase';
import { thumbUrl } from '../../services/images';

export const ExampleAlbums = React.createContext<ExampleAlbum[]>([]);
const useAlbum = (n: number): ExampleAlbum | undefined => useContext(ExampleAlbums)[n];

/** Cover stand-ins: a gradient between two theme colours, with a disc. */
const TINTS: [string, string][] = [
  [colors.accent, colors.bgDeep],
  [colors.gold, colors.danger],
  [colors.success, colors.bgDeep],
  [colors.danger, colors.cardRaised],
  [colors.cardRaised, colors.accent],
  [colors.gold, colors.bgDeep],
  [colors.accent, colors.success],
  [colors.danger, colors.gold],
];

export function MockCover({ size, n, badge }: { size: number; n: number; badge?: { text: string; gold?: boolean } }) {
  const [a, b] = TINTS[n % TINTS.length];
  const album = useAlbum(n);
  const [src, setSrc] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const url = src ?? (album ? thumbUrl(album.art, size) ?? album.art : null);
  return (
    <div
      aria-hidden
      style={{
        width: size, height: size, borderRadius: size > 80 ? 12 : 6, flexShrink: 0, position: 'relative', overflow: 'hidden',
        background: `linear-gradient(135deg, ${a}, ${b})`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
      }}
    >
      <div style={{ width: size * 0.42, height: size * 0.42, borderRadius: '50%', background: 'rgba(0,0,0,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: size * 0.1, height: size * 0.1, borderRadius: '50%', background: 'rgba(255,255,255,0.35)' }} />
      </div>
      {url ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          onLoad={() => setShown(true)}
          // No thumbnail yet → the original.
          onError={() => { if (album && url !== album.art) setSrc(album.art); }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: shown ? 1 : 0, transition: 'opacity 500ms ease' }}
        />
      ) : null}
      {badge ? (
        <div style={{
          position: 'absolute', left: 6, bottom: 6, padding: '2px 7px', borderRadius: 999, fontSize: 11, fontWeight: 700,
          background: badge.gold ? colors.gold : 'rgba(0,0,0,0.7)', color: badge.gold ? colors.onGold : colors.text,
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}>{badge.text}</div>
      ) : null}
    </div>
  );
}

/** A phone-ish frame around a mock screen. */
export function MockFrame({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <View style={styles.frame} accessibilityLabel={label} role="img">
      {children}
    </View>
  );
}

function Chip({ text, gold }: { text: string; gold?: boolean }) {
  return (
    <View style={[styles.chip, gold && styles.chipGold]}>
      <Text style={[styles.chipText, gold && { color: colors.gold }]}>{text}</Text>
    </View>
  );
}

/** Store mode: the card a barcode scan shows. */
export function ScanMock() {
  const al = useAlbum(0);
  const title = al?.album ?? 'Rumours';
  const line = al ? [al.artist.replace(/\s+\(\d+\)$/, ''), al.year, al.label].filter(Boolean).join(' · ') : 'Fleetwood Mac · 1977 · Warner Bros.';
  return (
    <MockFrame label="A barcode scan in Vinyly: the album is on your wish list, with an I bought it button">
      <View style={styles.scanTop}>
        <Ionicons name="barcode-outline" size={18} color={colors.accent} />
        <Text style={styles.small}>Barcode scanned</Text>
      </View>
      <View style={{ alignItems: 'center', marginTop: 10 }}>
        <MockCover size={150} n={0} />
        <Text style={[type.cardTitle, { marginTop: 12, textAlign: 'center' }]} numberOfLines={2}>{title}</Text>
        <Text style={[styles.small, { textAlign: 'center' }]} numberOfLines={1}>{line}</Text>
      </View>
      <View style={styles.goldBox}>
        <Ionicons name="heart" size={16} color={colors.gold} />
        <Text style={[styles.goldText]}>On your wish list!</Text>
      </View>
      <View style={styles.goldBtn}>
        <Ionicons name="checkmark-circle" size={18} color={colors.onGold} />
        <Text style={styles.goldBtnText}>I bought it!</Text>
      </View>
      <View style={styles.chips}>
        <Text style={styles.small}>Also in</Text>
        <Chip text="Grandpa Joe" />
        <Text style={styles.small}>Wanted by</Text>
        <Chip text="Maya" gold />
      </View>
    </MockFrame>
  );
}

/** Gift claiming on someone else's wish list. */
export function GiftMock() {
  return (
    <MockFrame label="Maya's wish list: one album is marked taken, and an I'm getting this button">
      <Text style={type.heading}>Maya’s Wish List <Text style={styles.count}>5</Text></Text>
      <View style={styles.coverRow}>
        <MockCover size={78} n={5} badge={{ text: 'Taken' }} />
        <MockCover size={78} n={6} badge={{ text: 'You’re getting it', gold: true }} />
        <MockCover size={78} n={7} />
      </View>
      <View style={[styles.goldBtn, { marginTop: 18 }]}>
        <Ionicons name="gift" size={18} color={colors.onGold} />
        <Text style={styles.goldBtnText}>I’m getting this</Text>
      </View>
      <Text style={[styles.small, { textAlign: 'center', marginTop: 8 }]}>
        Your group sees it’s taken, so nobody buys it twice. Maya won’t.
      </Text>
    </MockFrame>
  );
}

/** Explore: the group's collections + leaderboard. */
export function GroupMock() {
  const people: [string, number, number][] = [['The Parkers', 412, 8], ['Grandpa Joe', 1186, 11], ['Maya', 37, 14]];
  return (
    <MockFrame label="Your group in Vinyly: three collections with album counts and a leaderboard">
      <View style={styles.groupHead}>
        <Ionicons name="people" size={16} color={colors.accent} />
        <Text style={styles.small}>Parker Family &amp; Friends · 3 people</Text>
      </View>
      {people.map(([name, n, t]) => (
        <View key={name} style={styles.person}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{name.replace('The ', '')[0]}</Text></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={type.cardTitle} numberOfLines={1}>{name}</Text>
            <Text style={styles.small}>{n.toLocaleString('en-US')} albums</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <MockCover size={30} n={t} />
            <MockCover size={30} n={t + 1} />
            <MockCover size={30} n={t + 2} />
          </View>
        </View>
      ))}
      <View style={styles.leader}>
        <Ionicons name="trophy" size={16} color={colors.gold} />
        <Text style={styles.small}><Text style={{ color: colors.text, fontWeight: '700' }}>Maya</Text> is top collector this month</Text>
      </View>
    </MockFrame>
  );
}

/** Shop tab: everyone's wish lists, lettered like record bins. */
export function ShopMock() {
  const sample: { album: string; artist: string; n: number }[] = [
    { album: 'Blue', artist: 'Joni Mitchell', n: 1 },
    { album: 'Bon Iver, Bon Iver', artist: 'Bon Iver', n: 2 },
    { album: 'Rumours', artist: 'Fleetwood Mac', n: 3 },
    { album: 'Songs in the Key of Life', artist: 'Stevie Wonder', n: 4 },
  ];
  const all = useContext(ExampleAlbums);
  const clean = (a: string) => a.replace(/\s+\(\d+\)$/, '');
  const bin = (a: string) => (clean(a).replace(/^the\s+/i, '')[0] ?? '#').toUpperCase();
  // Real albums when loaded, sorted and lettered like the Shop tab's bins.
  const list = (all.length > 4 ? [1, 2, 3, 4].map((n) => ({ album: all[n].album, artist: clean(all[n].artist), n })) : sample)
    .sort((x, y) => bin(x.artist).localeCompare(bin(y.artist)) || x.artist.localeCompare(y.artist));
  const who = ['You, Maya', 'Grandpa Joe', 'You', 'Maya (you’re getting it)'];
  const rows = list.map((r, i) => ({
    ...r, who: who[i], mine: i % 2 === 0, ticked: i === 2,
    letter: i === 0 || bin(list[i - 1].artist) !== bin(r.artist) ? bin(r.artist) : undefined,
  }));
  return (
    <MockFrame label="The Shop tab: everyone's wish lists in one list, sorted like record bins">
      <Text style={type.heading}>Shop</Text>
      <View style={[styles.chips, { marginTop: 8 }]}>
        <Chip text="Everyone" gold />
        <Chip text="Me" />
        <Chip text="🎁 Gifts I’m getting" />
      </View>
      {rows.map((r) => (
        <View key={r.n}>
          {r.letter ? <Text style={styles.binLetter}>{r.letter}</Text> : null}
          <View style={styles.shopRow}>
            <MockCover size={40} n={r.n} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.shopTitle} numberOfLines={1}>{r.album}</Text>
              <Text style={styles.small} numberOfLines={1}>{r.artist} · {r.who}</Text>
            </View>
            {r.mine
              ? <View style={[styles.box, r.ticked && styles.boxOn]}>{r.ticked ? <Ionicons name="checkmark" size={14} color={colors.onAccent} /> : null}</View>
              : <Ionicons name="gift-outline" size={20} color={colors.gold} />}
          </View>
        </View>
      ))}
      <View style={[styles.goldBtn, { backgroundColor: colors.accent }]}>
        <Text style={[styles.goldBtnText, { color: colors.onAccent }]}>I bought these! (1)</Text>
      </View>
    </MockFrame>
  );
}

/** Public link: a collection anyone can open. */
export function ShareMock() {
  return (
    <MockFrame label="A public collection page with its link">
      <View style={styles.urlBar}>
        <Ionicons name="lock-closed" size={12} color={colors.textMuted} />
        <Text style={styles.small} numberOfLines={1}>vinyly.ai/c?u=parkerfamily</Text>
      </View>
      <Text style={[type.title, { marginTop: 14 }]}>The Parkers</Text>
      <Text style={styles.small}>412 albums · 18 on the wish list</Text>
      <View style={[styles.coverRow, { flexWrap: 'wrap' }]}>
        {[17, 18, 19, 20, 21, 22, 23, 24].map((i) => <MockCover key={i} size={56} n={i} />)}
      </View>
    </MockFrame>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%', maxWidth: 340, alignSelf: 'center', backgroundColor: colors.card, borderRadius: 24,
    padding: 18, borderWidth: 1, borderColor: colors.borderStrong,
    boxShadow: '0 24px 60px rgba(0,0,0,0.45)', // web-only
  },
  small: { ...type.caption, color: colors.textSecondary },
  count: { color: colors.textMuted, fontWeight: '600' },
  scanTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  goldBox: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14,
    backgroundColor: colors.goldSoft, borderRadius: radius.md, paddingVertical: 8,
  },
  goldText: { color: colors.gold, fontWeight: '700', fontSize: 14 },
  goldBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10,
    backgroundColor: colors.gold, borderRadius: radius.md, paddingVertical: 12,
  },
  goldBtnText: { color: colors.onGold, fontWeight: '700', fontSize: 15 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 14 },
  chip: { backgroundColor: colors.cardRaised, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  chipGold: { backgroundColor: colors.goldSoft },
  chipText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  coverRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.accent, fontWeight: '800', fontSize: 15 },
  leader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  binLetter: { ...type.section, color: colors.accent, marginTop: 12, marginBottom: 2 },
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  shopTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  urlBar: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.bg, borderRadius: radius.pill,
    paddingHorizontal: 12, paddingVertical: 7,
  },
});
