import type { PropsWithChildren } from 'react';
import { ScrollViewStyleReset } from 'expo-router/html';

/**
 * The HTML shell of every pre-rendered web page (same as Expo Router's
 * default, plus the home-screen bits).
 *
 * - Icons + manifest: "Add to Home Screen" uses the Vinyly record icon.
 *   Without them iPhones made a letter "V" tile and Android used the 32 px
 *   favicon. Files live in /public (copied to the site root on export).
 * - viewport-fit=cover: tells a saved web app how much room the home
 *   indicator needs (bottom safe-area inset), so the tab bar sits above it.
 *   In a normal browser tab the insets are 0, so nothing changes there.
 * - Status bar "black-translucent": recent iOS draws a home-screen web app
 *   under the status bar whatever this says (a "black" setting was ignored
 *   on the owner's iPhone), so the app handles the top inset itself.
 * - Standalone height: in an iPhone home-screen web app, height:100% comes
 *   out one status bar short of the screen (gap under the tab bar). There,
 *   and only there (display-mode: standalone), the page is sized to 100vh.
 *   Browser tabs keep 100% (100vh is wrong there with the URL bar).
 *   See also SAFE_* edges in src/theme.ts (the other half of that fix).
 * - Dark background on <html>/<body> so the areas behind the status bar and
 *   home indicator match the app instead of flashing white.
 */
const SHELL_CSS = [
  'html,body{background-color:#1a1a2e}',
  '@media all and (display-mode: standalone){html,body,#root{height:100vh}}',
].join('');

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover" />
        <meta name="theme-color" content="#1a1a2e" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Vinyly" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
        <link rel="manifest" href="/manifest.json" />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: SHELL_CSS }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
