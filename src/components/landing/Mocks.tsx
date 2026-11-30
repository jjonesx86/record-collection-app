/**
 * Small pictures of the app for the landing page (app/index.tsx), drawn
 * with the app's own colours and shapes (no screenshots to keep up to date).
 * Covers and titles are a fixed set from the owner's collection, built into
 * the site by scripts/landing/build.py (covers.ts + public/landing/), so they
 * are in the pre-rendered HTML and the page makes no database calls. Cover
 * number n = LANDING_ALBUMS[n]. The people are made up.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, type } from '../../theme';
import { LANDING_ALBUMS } from './covers';

const albumAt = (n: number) => LANDING_ALBUMS[n % LANDING_ALBUMS.length];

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

export function MockCover({ size, n, badge, priority }: { size: number; n: number; badge?: { text: string; gold?: boolean }; priority?: boolean }) {
  const [a, b] = TINTS[n % TINTS.length];
  const album = albumAt(n);
  return (
    <div
      aria-hidden
      style={{
        width: size, height: size, borderRadius: size > 80 ? 12 : 6, flexShrink: 0, position: 'relative', overflow: 'hidden',
        background: `linear-gradient(135deg, ${a}, ${b})`,
        boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
      }}
    >
      <img
        // 128 px copies up to 64 px on screen (sharp on 2x screens), else 320 px.
        src={size > 64 ? album.md : album.sm}
        alt=""
        width={size}
        height={size}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        {...(priority ? { fetchPriority: 'high' } : {})}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
      />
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
  const al = albumAt(0);
  const title = al.album;
  const line = [al.artist, al.year, al.label].join(' · ');
  return (
    <MockFrame label="A barcode scan in Vinyly: the album is on your wish list, with an I bought it button">
      <View style={styles.scanTop}>
        <Ionicons name="barcode-outline" size={18} color={colors.accent} />
        <Text style={styles.small}>Barcode scanned</Text>
      </View>
      <View style={{ alignItems: 'center', marginTop: 10 }}>
        <MockCover size={150} n={0} priority />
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
  const bin = (a: string) => (a.replace(/^the\s+/i, '')[0] ?? '#').toUpperCase();
  // Sorted and lettered like the Shop tab's record bins.
  const list = [1, 2, 3, 4].map((n) => ({ album: albumAt(n).album, artist: albumAt(n).artist, n }))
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
