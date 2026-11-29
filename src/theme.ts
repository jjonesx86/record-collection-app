/**
 * Vinyly's one look: dark navy, dark cards, covers first, sky-blue accent,
 * gold for the wish list, red only for destructive actions. Every screen
 * takes its colours, sizes and header style from here (Nov 2026 redesign).
 */
import { Platform, TextStyle, ViewStyle } from 'react-native';

export const colors = {
  bg: '#1a1a2e',            // page background
  bgDeep: '#141426',        // tab bar, behind sheets
  card: '#23233a',          // cards, grouped rows, inputs
  cardRaised: '#2c2c47',    // pressed / selected card, chips
  border: 'rgba(255,255,255,0.08)',
  borderStrong: 'rgba(255,255,255,0.16)',
  text: '#ffffff',
  textSecondary: 'rgba(255,255,255,0.66)',
  textMuted: 'rgba(255,255,255,0.45)',
  accent: '#5BB8FF',        // links, primary buttons, selected state
  accentSoft: 'rgba(91,184,255,0.14)',
  onAccent: '#0d1b2a',      // text on accent buttons
  gold: '#F5A623',          // wish list
  goldSoft: 'rgba(245,166,35,0.14)',
  onGold: '#1a1a2e',
  success: '#34C759',
  danger: '#FF6B6B',
  dangerSoft: 'rgba(255,107,107,0.12)',
  placeholder: '#2a2a44',   // missing cover / photo
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

/** Readable content width on desktop. */
export const MAX_WIDTH = 720;
export const MAX_WIDTH_WIDE = 1100;

/**
 * One type scale for every screen (Nov 2026 font audit):
 *  hero 26  album name on its page, collection name on the public page
 *  title 22 the one big in-page title (Add an Album, Import Complete)
 *  heading 17 screen titles (headers), section headings (Wish List,
 *            Leaderboard, Recent Activity), dialog and empty-state titles
 *  cardTitle 16 names on cards and tiles
 *  body 16 / secondary 14 / caption 12; `section` = small uppercase label
 * Section headings are never bigger than the screen title.
 */
export const type = {
  hero: { fontSize: 26, fontWeight: '800', color: colors.text } as TextStyle,
  title: { fontSize: 22, fontWeight: '800', color: colors.text } as TextStyle,
  heading: { fontSize: 17, fontWeight: '700', color: colors.text } as TextStyle,
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text } as TextStyle,
  body: { fontSize: 16, color: colors.text } as TextStyle,
  secondary: { fontSize: 14, color: colors.textSecondary } as TextStyle,
  caption: { fontSize: 12, color: colors.textMuted } as TextStyle,
  /** Section labels everywhere: "WISH LIST", "COLLECTION PROFILE", "BY GENRE". */
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: colors.textMuted, textTransform: 'uppercase' } as TextStyle,
};

/** Centred column with a readable max width (phones: full width). */
export const column = (max = MAX_WIDTH): ViewStyle => ({ width: '100%', maxWidth: max, alignSelf: 'center' });

/** Stack / tab header options shared by every screen. */
export const headerOptions = {
  headerStyle: { backgroundColor: colors.bg },
  headerTintColor: colors.text,
  headerTitleStyle: { color: colors.text, fontWeight: '700' as const, fontSize: 17 }, // = type.heading
  headerShadowVisible: false,          // no hairline under the header
  headerBackButtonDisplayMode: 'minimal' as const, // just the chevron, no squeezed back title
  contentStyle: { backgroundColor: colors.bg },
};

/** Desktop hover feedback for web (no-op on native). */
export const webHover = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : {};

/**
 * SafeAreaView edges. ALWAYS pass one of these objects, never an array like
 * ['bottom']: react-native-safe-area-context 5.x on web treats edges missing
 * from an array as "additive", so ['bottom'] padded the TOP too. In a browser
 * tab the insets are 0 so nobody noticed, but in an iPhone home-screen web
 * app every screen below a header got the status-bar height twice.
 * Tab screens use SAFE_NONE (their header and the tab bar already handle the
 * insets); stack screens without a tab bar use SAFE_BOTTOM; screens without
 * a header use SAFE_TOP (Collection) or the default (all edges: sign-in).
 */
export const SAFE_NONE = { top: 'off', bottom: 'off', left: 'off', right: 'off' } as const;
export const SAFE_TOP = { top: 'additive', bottom: 'off', left: 'off', right: 'off' } as const;
export const SAFE_BOTTOM = { top: 'off', bottom: 'additive', left: 'off', right: 'off' } as const;
