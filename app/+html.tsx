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
 * - Status bar style "black" (NOT "black-translucent"): iOS keeps the status
 *   bar solid and starts the page below it. Translucent mode made iOS
 *   double-count the status bar in headers (empty band under every title)
 *   and size the page one status bar too short (gap under the tab bar).
 * - Dark background on <html>/<body> so the areas behind the status bar and
 *   home indicator match the app instead of flashing white.
 */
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
        <meta name="apple-mobile-web-app-status-bar-style" content="black" />
        <meta name="apple-mobile-web-app-title" content="Vinyly" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
        <link rel="manifest" href="/manifest.json" />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: 'html,body{background-color:#1a1a2e}' }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
