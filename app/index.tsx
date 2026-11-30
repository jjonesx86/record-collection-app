/**
 * vinyly.ai/ — the landing page for visitors (what Vinyly is, how it works,
 * example flows, FAQ, sign-up), pre-rendered so search engines and AI
 * crawlers read it all. Signed-in people never stay here: if a saved
 * session exists we show the splash and send them into the app (Collection,
 * or the invite they came from), as this page always did.
 *
 * Layout needs no screen-width checks: rows wrap (flexWrap + flexBasis), so
 * the pre-rendered HTML is already right on phones and desktops.
 * FAQ answers are in FAQ below and also go into the FAQPage data (JSON-LD),
 * so the visible text and the structured data never disagree.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Href, Link } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useCollectionStore } from '../src/store/collectionStore';
import { getCurrentUser, fetchExampleCollection, fetchUserProfile, ExampleAlbum } from '../src/services/supabase';
import { colors, radius, type, webHover, MAX_WIDTH_WIDE } from '../src/theme';
import { afterSignInPath } from '../src/services/invite';
import { Seo, SITE_URL } from '../src/components/Seo';
import { CoverWall } from '../src/components/CoverWall';
import { EXAMPLE_HREF as EXAMPLE } from '../src/components/AuthShell';
import { ExampleAlbums, GiftMock, GroupMock, ScanMock, ShareMock, ShopMock } from '../src/components/landing/Mocks';

const TITLE = 'Vinyly — catalog your vinyl records and share them with family & friends';
const DESCRIPTION =
  'Vinyly is a free web app for vinyl record collectors. Scan a barcode to add an album, keep a wish list, ' +
  'see what your family and friends own, and claim gifts so nobody buys the same record twice.';
const EXAMPLE_HREF = EXAMPLE as Href;

function webRedirect(path: string) {
  if (typeof window !== 'undefined') window.location.href = path;
}

/** Is a Supabase session saved in this browser? (sync, no network) */
function hasSavedSession(): boolean {
  try {
    return Object.keys(window.localStorage).some((k) => /^sb-.*-auth-token$/.test(k));
  } catch {
    return false;
  }
}

async function enterApp(stay: () => void) {
  try {
    const user = await getCurrentUser();
    if (!user) { stay(); return; }
    try {
      const profile = await fetchUserProfile();
      const { setCollectionName, setProfileImageUri } = useCollectionStore.getState();
      if (profile) {
        setCollectionName(profile.collection_name);
        setProfileImageUri(profile.profile_image_url);
      }
    } catch { /* proceed even if the profile fetch fails */ }
    webRedirect(afterSignInPath());
  } catch {
    stay();
  }
}

// ── Content ───────────────────────────────────────────────────────────────

type Icon = keyof typeof Ionicons.glyphMap;

const STEPS: { icon: Icon; title: string; text: string }[] = [
  { icon: 'barcode-outline', title: 'Add your records', text: 'Scan the barcode with your phone, search by artist and title, type it in, or import a spreadsheet. Covers, years, labels and tracklists fill in by themselves.' },
  { icon: 'people-outline', title: 'Invite your people', text: 'Start a group and send the invite link or QR code to family and friends. Everyone in the group can browse each other’s shelves and wish lists.' },
  { icon: 'gift-outline', title: 'Shop and gift smarter', text: 'In the record store, scan to see if it’s on your wish list or already at home. Before a birthday, claim a gift so nobody else buys it.' },
];

const FLOWS: { eyebrow: string; title: string; text: string; points: string[]; mock: React.ReactNode }[] = [
  {
    eyebrow: 'At the record store',
    title: 'Scan in the shop. Know in a second.',
    text: 'Every scan shows an answer card first: is it on your wish list, is it already on your shelf (this exact pressing or another one), and who in your group owns it or wants it.',
    points: ['“I bought it!” moves it from your wish list to your collection', 'Scan a whole stack without leaving the camera', 'The Shop tab lists everyone’s wish lists, sorted like record bins'],
    mock: <ShopMock />,
  },
  {
    eyebrow: 'For gift-givers',
    title: 'No more duplicate birthday records.',
    text: 'Open someone’s wish list and tap “I’m getting this”. The rest of the group sees it’s taken; the person who wants it never does, so the surprise stays a surprise.',
    points: ['Works from their collection page or the Shop tab', 'Changed your mind? Un-claim it with one tap', 'The claim disappears once they own the record'],
    mock: <GiftMock />,
  },
  {
    eyebrow: 'With your group',
    title: 'Every shelf in the family, in one place.',
    text: 'See what your parents, kids, siblings and record-loving friends own. Find out who already has an album before you borrow, buy or recommend it.',
    points: ['“Also in…” and “Wanted by…” on every album', 'Recent activity and a friendly leaderboard (small collections can win)', 'Collection stats: genres, decades, labels and more'],
    mock: <GroupMock />,
  },
  {
    eyebrow: 'Share with anyone',
    title: 'A link to show off your collection.',
    text: 'Turn on a public link and anyone can browse your collection and wish list — no account needed. Handy for a gift-giving relative or a fellow collector. Switch it off whenever you like.',
    points: ['Search, sort and filter by genre or decade', 'Listen on Apple Music or Spotify from any album', 'Buy links to your local record store, Amazon or Discogs'],
    mock: <ShareMock />,
  },
];

const FEATURES: { icon: Icon; title: string; text: string; gold?: boolean }[] = [
  { icon: 'barcode-outline', title: 'Barcode scanning', text: 'Point your phone’s camera at the barcode; Vinyly finds the release on Discogs.' },
  { icon: 'heart-outline', title: 'Wish list', text: 'Keep the albums you want separate from the ones you own.', gold: true },
  { icon: 'image-outline', title: 'Covers & tracklists', text: 'Filled in automatically from Discogs and MusicBrainz. Flip a cover to see its tracks, side by side.' },
  { icon: 'storefront-outline', title: 'Store mode', text: 'Scan in the shop to see instantly whether you need it.' },
  { icon: 'gift-outline', title: 'Gift claiming', text: 'Quietly reserve a gift from someone’s wish list.', gold: true },
  { icon: 'musical-notes-outline', title: 'Listen & buy', text: 'Apple Music and Spotify links, plus record store, Amazon and Discogs.' },
  { icon: 'stats-chart-outline', title: 'Stats & leaderboard', text: 'Top genres and decades, streaks, wish-list wins.' },
  { icon: 'download-outline', title: 'CSV import & backup', text: 'Bring a spreadsheet in; export your whole collection any time.' },
  { icon: 'phone-portrait-outline', title: 'No app to install', text: 'Works in any browser. Add it to your home screen for an app-like feel.' },
];

const FAQ: { q: string; a: string }[] = [
  { q: 'What is Vinyly?', a: 'Vinyly is a web app for cataloging a vinyl record collection and sharing it with family and friends. You add records by scanning their barcodes, searching by artist and title, typing them in or importing a spreadsheet, keep a wish list, and see the collections and wish lists of the people in your group.' },
  { q: 'Is Vinyly free?', a: 'Yes. Creating an account and using every feature is free.' },
  { q: 'Do I need to download an app?', a: 'No. Vinyly runs in the web browser on your phone, tablet or computer, including the barcode scanner, which uses your phone’s camera. On a phone you can add it to your home screen so it opens like an app.' },
  { q: 'Who can see my record collection?', a: 'Only the people in your group: family and friends you invite. Collections are private otherwise, and nobody can browse or search for groups. If you want to, you can turn on a public link that lets anyone with the link view your collection, and switch it off again at any time.' },
  { q: 'How do groups work?', a: 'Create a group, then share its invite link or QR code. Everyone in the group sees each other’s collections and wish lists, and anyone in the group can invite more people. You can be in one group at a time, and leaving a group never deletes your records.' },
  { q: 'How does gift claiming work?', a: 'When you open an album on someone else’s wish list, tap “I’m getting this”. Everyone else in your group sees that it’s taken, so nobody buys it twice, but the person who wants it never sees the claim.' },
  { q: 'Where does the album information come from?', a: 'Album details come from Discogs, with MusicBrainz and the Cover Art Archive as a fallback. Vinyly fills in missing covers, years, labels, genres and tracklists in the background, and you can always edit them or use your own photo as the cover.' },
  { q: 'Can I import a collection I already keep in a spreadsheet?', a: 'Yes. Import a CSV file with at least Artist and Album columns (Genre, Year, Label and Wish List are picked up too). You can also export your whole collection to CSV as a backup at any time.' },
  { q: 'Can I delete my account?', a: 'Yes. Settings → Delete My Account removes your account, your records, your photos and your group membership.' },
];

const JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      '@id': `${SITE_URL}/#app`,
      name: 'Vinyly',
      url: SITE_URL,
      description: DESCRIPTION,
      applicationCategory: 'LifestyleApplication',
      applicationSubCategory: 'Vinyl record collection catalog',
      operatingSystem: 'Any (web browser)',
      browserRequirements: 'Requires JavaScript. Barcode scanning needs a camera.',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      featureList: FEATURES.map((f) => f.title),
      image: `${SITE_URL}/og-image.png`,
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: 'Vinyly',
      url: SITE_URL,
    },
    {
      '@type': 'FAQPage',
      mainEntity: FAQ.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ],
};

// ── Page ──────────────────────────────────────────────────────────────────

export default function LandingPage() {
  // Pre-rendered (and first painted) as the landing page; switched to the
  // splash after mount when this browser has a saved session.
  const [entering, setEntering] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // A password-reset link that fell back to the site root (redirect URL not
    // allowed in Supabase): hand its tokens to the reset page.
    if (/type=recovery/.test(window.location.hash)) {
      window.location.replace('/auth/reset' + window.location.hash);
      return;
    }
    if (hasSavedSession()) {
      setEntering(true);
      enterApp(() => setEntering(false));
    }
  }, []);

  return (
    <>
      <Seo title={TITLE} description={DESCRIPTION} path="/" jsonLd={JSON_LD} />
      {entering ? <Splash /> : <Landing />}
    </>
  );
}

function Splash() {
  return (
    <View style={styles.splash}>
      <Text style={styles.splashName}>Vinyly</Text>
      <Image source={require('../assets/logo-web.jpg')} style={styles.splashLogo} resizeMode="contain" />
    </View>
  );
}

/**
 * Real covers for the pictures: the site owner's public collection, fetched
 * after the page has loaded and the browser is idle (like the cover wall),
 * so they never slow down the first paint. Pre-rendered with swatches.
 */
function useExampleAlbums(): ExampleAlbum[] {
  const [albums, setAlbums] = useState<ExampleAlbum[]>([]);
  useEffect(() => {
    let cancelled = false;
    const go = () => fetchExampleCollection().then((c) => { if (!cancelled && c) setAlbums(c.albums); }).catch(() => {});
    const idle = (cb: () => void) =>
      ('requestIdleCallback' in window ? (window as unknown as { requestIdleCallback: (f: () => void, o?: object) => number }).requestIdleCallback(cb, { timeout: 1500 }) : setTimeout(cb, 300));
    if (document.readyState === 'complete') idle(go);
    else window.addEventListener('load', () => idle(go), { once: true });
    return () => { cancelled = true; };
  }, []);
  return albums;
}

function Landing() {
  const albums = useExampleAlbums();
  return (
    <ExampleAlbums.Provider value={albums}>
    <ScrollView style={styles.page} contentContainerStyle={{ paddingBottom: 24 }}>
      {/* Hero, over the drifting wall of real covers from shared collections */}
      <View style={styles.hero}>
        <CoverWall />
        <div aria-hidden style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(26,26,46,0.72) 0%, rgba(26,26,46,0.86) 60%, ${colors.bg} 100%)` }} />
        <View style={styles.inner}>
          <Nav />
          <View style={styles.heroRow}>
            <View style={styles.heroText}>
              <Text style={styles.eyebrow}>For vinyl collectors, families and friends</Text>
              <Text role="heading" aria-level={1} style={styles.h1}>
                Your record collection, shared with the people you love.
              </Text>
              <Text style={styles.lead}>
                Vinyly is a free web app for cataloging vinyl. Scan a barcode to add an album, keep a wish list,
                and see what your family and friends own — so you never buy the same record twice, and gifts are easy.
              </Text>
              <View style={styles.ctaRow}>
                <Link href="/auth/signup" style={[styles.btn, styles.btnPrimary]}>
                  <Text style={styles.btnPrimaryText}>Create your free account</Text>
                </Link>
                <Link href={EXAMPLE_HREF} style={[styles.btn, styles.btnGhost]}>
                  <Text style={styles.btnGhostText}>See an example collection</Text>
                </Link>
              </View>
              <Text style={styles.fine}>Works in any browser on your phone or computer · nothing to install</Text>
            </View>
            <View style={styles.heroMock}><ScanMock /></View>
          </View>
        </View>
      </View>

      {/* How it works */}
      <View style={[styles.inner, styles.section]}>
        <Text role="heading" aria-level={2} style={styles.h2}>How Vinyly works</Text>
        <View style={styles.grid}>
          {STEPS.map((s, i) => (
            <View key={s.title} style={[styles.card, styles.stepCard]}>
              <View style={styles.stepHead}>
                <View style={styles.stepNum}><Text style={styles.stepNumText}>{i + 1}</Text></View>
                <Ionicons name={s.icon} size={22} color={colors.accent} />
              </View>
              <Text role="heading" aria-level={3} style={styles.h3}>{s.title}</Text>
              <Text style={styles.body}>{s.text}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Example flows */}
      {FLOWS.map((f, i) => (
        <View key={f.title} style={[styles.inner, styles.section]}>
          <View style={[styles.flowRow, i % 2 === 1 && styles.flowRowReverse]}>
            <View style={styles.flowText}>
              <Text style={styles.eyebrow}>{f.eyebrow}</Text>
              <Text role="heading" aria-level={2} style={styles.h2}>{f.title}</Text>
              <Text style={styles.lead}>{f.text}</Text>
              <View style={{ gap: 10, marginTop: 6 }}>
                {f.points.map((p) => (
                  <View key={p} style={styles.point}>
                    <Ionicons name="checkmark-circle" size={18} color={colors.accent} style={{ marginTop: 1 }} />
                    <Text style={[styles.body, { flex: 1 }]}>{p}</Text>
                  </View>
                ))}
              </View>
            </View>
            <View style={styles.flowMock}>{f.mock}</View>
          </View>
        </View>
      ))}

      {/* Features */}
      <View style={[styles.inner, styles.section]}>
        <Text role="heading" aria-level={2} style={styles.h2}>Everything a record collection needs</Text>
        <View style={styles.grid}>
          {FEATURES.map((f) => (
            <View key={f.title} style={[styles.card, styles.featureCard]}>
              <Ionicons name={f.icon} size={22} color={f.gold ? colors.gold : colors.accent} />
              <Text role="heading" aria-level={3} style={styles.h3}>{f.title}</Text>
              <Text style={styles.body}>{f.text}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Privacy */}
      <View style={[styles.inner, styles.section]}>
        <View style={[styles.card, styles.privacy]}>
          <Ionicons name="lock-closed-outline" size={28} color={colors.accent} />
          <View style={{ flex: 1, minWidth: 240, gap: 8 }}>
            <Text role="heading" aria-level={2} style={styles.h2Small}>Private by default</Text>
            <Text style={styles.body}>
              Your collection is visible only to the group you choose. There’s no public directory and no way to
              search for other people’s groups — you join by invitation. Public links are off until you turn
              them on, and you can delete your account and everything in it yourself, any time.
            </Text>
            <Link href="/privacy" style={styles.link}>Read the privacy policy →</Link>
          </View>
        </View>
      </View>

      {/* FAQ */}
      <View style={[styles.inner, styles.section]}>
        <Text role="heading" aria-level={2} style={styles.h2}>Questions</Text>
        <View style={{ gap: 12 }}>
          {FAQ.map(({ q, a }) => (
            <View key={q} style={[styles.card, { gap: 6 }]}>
              <Text role="heading" aria-level={3} style={styles.h3}>{q}</Text>
              <Text style={styles.body}>{a}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Final call to action */}
      <View style={[styles.inner, styles.section]}>
        <View style={[styles.card, styles.finalCta]}>
          <Text role="heading" aria-level={2} style={[styles.h2, { textAlign: 'center' }]}>Start your collection</Text>
          <Text style={[styles.lead, { textAlign: 'center' }]}>
            It takes a minute to sign up. Scan your first record, then invite the family.
          </Text>
          <View style={[styles.ctaRow, { justifyContent: 'center' }]}>
            <Link href="/auth/signup" style={[styles.btn, styles.btnPrimary]}>
              <Text style={styles.btnPrimaryText}>Create your free account</Text>
            </Link>
            <Link href="/auth/login" style={[styles.btn, styles.btnGhost]}>
              <Text style={styles.btnGhostText}>Sign in</Text>
            </Link>
          </View>
        </View>
      </View>

      {/* Footer */}
      <View style={[styles.inner, styles.footer]}>
        <Text style={styles.footerBrand}>Vinyly</Text>
        <View style={styles.footerLinks}>
          <Link href={EXAMPLE_HREF} style={styles.footerLink}>Example collection</Link>
          <Link href="/auth/signup" style={styles.footerLink}>Create account</Link>
          <Link href="/auth/login" style={styles.footerLink}>Sign in</Link>
          <Link href="/privacy" style={styles.footerLink}>Privacy</Link>
          <Link href="/terms" style={styles.footerLink}>Terms</Link>
        </View>
        <Text style={styles.fine}>Album data from Discogs and MusicBrainz.</Text>
      </View>
    </ScrollView>
    </ExampleAlbums.Provider>
  );
}

function Nav() {
  return (
    <View style={styles.nav}>
      <View style={styles.brand}>
        <Image source={require('../assets/logo-web.jpg')} style={styles.navLogo} accessibilityLabel="Vinyly logo" />
        <Text style={styles.navName}>Vinyly</Text>
      </View>
      <View style={styles.navLinks}>
        <Link href="/auth/login" style={styles.navLink}>Sign in</Link>
        <Link href="/auth/signup" style={[styles.btn, styles.btnPrimary, styles.btnSmall]}>
          <Text style={[styles.btnPrimaryText, { fontSize: 14 }]}>Sign up</Text>
        </Link>
      </View>
    </View>
  );
}

// Marketing headings are bigger than the app's type scale (hero 26): this is
// the one page that has to sell, and it's read like a web page, not an app.
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  splash: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  splashName: { fontSize: 44, fontWeight: '700', color: colors.text, letterSpacing: 2, marginBottom: 28 },
  splashLogo: { width: 160, height: 160, borderRadius: 36 },

  inner: { width: '100%', maxWidth: MAX_WIDTH_WIDE, alignSelf: 'center', paddingHorizontal: 20 },
  hero: { position: 'relative', overflow: 'hidden', paddingBottom: 56 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, gap: 12 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  navLogo: { width: 34, height: 34, borderRadius: 9 },
  navName: { fontSize: 20, fontWeight: '800', color: colors.text, letterSpacing: 0.5 },
  navLinks: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  navLink: { color: colors.text, fontSize: 15, fontWeight: '600', ...webHover },

  heroRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 40, marginTop: 36 },
  heroText: { flexGrow: 1, flexShrink: 1, flexBasis: 420, gap: 16 },
  heroMock: { flexGrow: 1, flexShrink: 1, flexBasis: 300 },
  eyebrow: { ...type.section, color: colors.accent },
  h1: { fontSize: 38, lineHeight: 45, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  h2: { fontSize: 30, lineHeight: 36, fontWeight: '800', color: colors.text, marginBottom: 14 },
  h2Small: { fontSize: 22, fontWeight: '800', color: colors.text },
  h3: { ...type.cardTitle, fontSize: 17 },
  lead: { fontSize: 18, lineHeight: 27, color: colors.textSecondary },
  body: { fontSize: 15, lineHeight: 22, color: colors.textSecondary },
  fine: { ...type.caption, lineHeight: 18 },
  link: { color: colors.accent, fontSize: 15, fontWeight: '700', ...webHover },

  ctaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 },
  btn: { borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center', ...webHover },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 14 },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: { color: colors.onAccent, fontSize: 16, fontWeight: '800' },
  btnGhost: { borderWidth: 1.5, borderColor: colors.borderStrong, backgroundColor: 'rgba(255,255,255,0.04)' },
  btnGhostText: { color: colors.text, fontSize: 16, fontWeight: '700' },

  section: { paddingTop: 64 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 20, borderWidth: 1, borderColor: colors.border },
  stepCard: { flexGrow: 1, flexShrink: 1, flexBasis: 280, gap: 8 },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  stepNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { color: colors.accent, fontWeight: '800' },
  featureCard: { flexGrow: 1, flexShrink: 1, flexBasis: 280, gap: 8 },

  flowRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 40 },
  flowRowReverse: { flexDirection: 'row-reverse' },
  flowText: { flexGrow: 1, flexShrink: 1, flexBasis: 380, gap: 10 },
  flowMock: { flexGrow: 1, flexShrink: 1, flexBasis: 300 },
  point: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },

  privacy: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, padding: 24 },
  finalCta: { alignItems: 'center', gap: 12, paddingVertical: 36, backgroundColor: colors.cardRaised },

  footer: { paddingTop: 48, gap: 12, alignItems: 'center' },
  footerBrand: { fontSize: 18, fontWeight: '800', color: colors.text },
  footerLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 18 },
  footerLink: { color: colors.textSecondary, fontSize: 14, ...webHover },
});
