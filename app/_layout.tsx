import { useEffect, useRef } from 'react';
import { Stack, router, Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { onAuthStateChange, fetchUserProfileById } from '../src/services/supabase';
import { useCollectionStore } from '../src/store/collectionStore';
import { headerOptions } from '../src/theme';
import { backTo } from '../src/components/HeaderBack';
import { afterSignInPath } from '../src/services/invite';


function webRedirect(path: string) {
  if (typeof window !== 'undefined') window.location.href = path;
}

// Password-reset links land here signed in; never bounce users off it.
const RESET_PATH = '/auth/reset';

// Pages viewable signed out: public links (/c?u=<slug>), group invites
// (/join?code=), and the legal pages.
// '/' is the landing page (signed-in visitors are sent on into the app).
const PUBLIC_PAGES = ['/', '/privacy', '/terms', '/join'];
function isPublicPath(pathname: string): boolean {
  return pathname === '/c' || pathname.startsWith('/c/') || PUBLIC_PAGES.includes(pathname);
}

function currentPath(): string {
  return typeof window !== 'undefined' ? window.location.pathname : '/';
}

/**
 * Collection name + photo for the header, loaded in the background (never
 * awaited inside the auth callback). Once per page load per user: Supabase
 * also sends SIGNED_IN whenever you come back to the tab.
 */
let profileLoadedFor: string | null = null;
function loadProfile(userId: string) {
  if (profileLoadedFor === userId) return;
  profileLoadedFor = userId;
  fetchUserProfileById(userId)
    .then(profile => {
      if (profile) {
        useCollectionStore.getState().setCollectionName(profile.collection_name);
        useCollectionStore.getState().setProfileImageUri(profile.profile_image_url);
      }
    })
    .catch(() => { profileLoadedFor = null; });
}

export default function RootLayout() {
  const initialised = useRef(false);
  // Register the icon font before any icon renders. During the static web
  // export this makes icons pre-render with their glyphs (and puts the font in
  // the page <head>); without it the HTML had empty icons that didn't match
  // the browser's first render: React hydration error #418. Not awaited.
  // A trimmed copy with only the icons we use (18 KB, not 390 KB); same font
  // name, so <Ionicons> uses it. scripts/icons.js checks it before deploys.
  useFonts({ ionicons: require('../assets/fonts/Ionicons-subset.ttf') });

  useEffect(() => {
    const { data: { subscription } } = onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') {
        const pathname = currentPath();
        if (pathname === RESET_PATH) {
          initialised.current = true;
          return;
        }
        if (session?.user) {
          // Refresh the collection name/photo on every page load (not only when
          // landing on / or a login page): opening e.g. Settings directly used
          // to show the default "My Record Collection". In the background, so
          // this callback never blocks.
          loadProfile(session.user.id);
        }
        // Only reroute from the root or auth pages — if already in the app, do nothing
        if (session?.user && (pathname === '/' || pathname.startsWith('/auth'))) {
          router.replace(afterSignInPath() as Href);
        } else if (!session && !pathname.startsWith('/auth') && !isPublicPath(pathname)) {
          router.replace('/auth/login' as Href);
        }
        initialised.current = true;
        return;
      }

      if (event === 'PASSWORD_RECOVERY') {
        // User arrived from a reset email (possibly at the Site URL root if the
        // redirect URL wasn't allowed). Send them to choose a new password.
        if (currentPath() !== RESET_PATH) {
          router.replace(RESET_PATH as Href);
        }
        return;
      }

      if (event === 'SIGNED_IN') {
        // Fetch profile in the background — never await inside this callback
        if (session?.user) {
          loadProfile(session.user.id);
        }
        const pathname = currentPath();
        if (pathname !== RESET_PATH && (pathname === '/' || pathname.startsWith('/auth'))) {
          router.replace(afterSignInPath() as Href);
        }
        return;
      }

      if (event === 'SIGNED_OUT') {
        profileLoadedFor = null;
        useCollectionStore.getState().clearAll();
        // The Shop tab's offline copy (list, basket, filter) belongs to this account.
        try {
          for (const k of Object.keys(window.localStorage)) if (k.startsWith('vinyly-shopping')) window.localStorage.removeItem(k);
        } catch { /* storage blocked */ }
        webRedirect('/auth/login');
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={headerOptions}
      >
        <Stack.Screen name="auth/login" options={{ headerShown: false }} />
        <Stack.Screen name="auth/signup" options={{ headerShown: false }} />
        <Stack.Screen name="auth/forgot" options={{ headerShown: false }} />
        <Stack.Screen name="auth/reset" options={{ headerShown: false }} />
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="c" options={{ headerShown: false }} />
        <Stack.Screen name="stats" options={{ title: 'Collection Stats', ...backTo('/home') }} />
        <Stack.Screen name="review" options={{ title: 'Review Suggestions', ...backTo('/account') }} />
        <Stack.Screen name="group" options={{ title: 'Group', ...backTo('/account') }} />
        <Stack.Screen name="join" options={{ title: 'Group invite', ...backTo('/') }} />
        <Stack.Screen name="account-security" options={{ title: 'Email & password', ...backTo('/account') }} />
        <Stack.Screen name="admin" options={{ title: 'Admin', ...backTo('/account') }} />
        <Stack.Screen name="admin/user" options={{ title: 'Account', ...backTo('/admin') }} />
        <Stack.Screen name="admin/group" options={{ title: 'Group (admin)', ...backTo('/admin') }} />
        <Stack.Screen name="collection/[id]" options={{ title: '' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy Policy', ...backTo('/') }} />
        <Stack.Screen name="terms" options={{ title: 'Terms of Service', ...backTo('/') }} />
      </Stack>
    </>
  );
}
