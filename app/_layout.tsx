import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { Stack, router, Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import { onAuthStateChange, fetchUserProfileById } from '../src/services/supabase';
import { useCollectionStore } from '../src/store/collectionStore';

const HEADER_BG = '#1a1a2e';

function webRedirect(path: string) {
  if (typeof window !== 'undefined') window.location.href = path;
}

// Password-reset links land here signed in; never bounce users off it.
const RESET_PATH = '/auth/reset';

// Pages viewable signed out: shared collections (/c?u=<slug>) and the legal pages.
const PUBLIC_PAGES = ['/privacy', '/terms'];
function isPublicPath(pathname: string): boolean {
  return pathname === '/c' || pathname.startsWith('/c/') || PUBLIC_PAGES.includes(pathname);
}

function currentPath(): string {
  return typeof window !== 'undefined' ? window.location.pathname : '/';
}

export default function RootLayout() {
  const initialised = useRef(false);
  // Register the icon font before any icon renders. During the static web
  // export this makes icons pre-render with their glyphs (and puts the font in
  // the page <head>); without it the HTML had empty icons that didn't match
  // the browser's first render: React hydration error #418. Not awaited.
  useFonts(Ionicons.font);

  useEffect(() => {
    const { data: { subscription } } = onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION' && Platform.OS === 'web') {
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
          fetchUserProfileById(session.user.id)
            .then(profile => {
              if (profile) {
                useCollectionStore.getState().setCollectionName(profile.collection_name);
                useCollectionStore.getState().setProfileImageUri(profile.profile_image_url);
              }
            })
            .catch(() => {});
        }
        // Only reroute from the root or auth pages — if already in the app, do nothing
        if (session?.user && (pathname === '/' || pathname.startsWith('/auth'))) {
          router.replace('/home' as Href);
        } else if (!session && !pathname.startsWith('/auth') && !isPublicPath(pathname)) {
          router.replace('/auth/login' as Href);
        }
        initialised.current = true;
        return;
      }

      if (event === 'PASSWORD_RECOVERY') {
        // User arrived from a reset email (possibly at the Site URL root if the
        // redirect URL wasn't allowed). Send them to choose a new password.
        if (Platform.OS !== 'web' || currentPath() !== RESET_PATH) {
          router.replace(RESET_PATH as Href);
        }
        return;
      }

      if (event === 'SIGNED_IN' && Platform.OS === 'web') {
        // Fetch profile in the background — never await inside this callback
        if (session?.user) {
          fetchUserProfileById(session.user.id)
            .then(profile => {
              if (profile) {
                useCollectionStore.getState().setCollectionName(profile.collection_name);
                useCollectionStore.getState().setProfileImageUri(profile.profile_image_url);
              }
            })
            .catch(() => {});
        }
        const pathname = currentPath();
        if (pathname !== RESET_PATH && (pathname === '/' || pathname.startsWith('/auth'))) {
          router.replace('/home' as Href);
        }
        return;
      }

      if (event === 'SIGNED_OUT') {
        useCollectionStore.getState().clearAll();
        if (Platform.OS === 'web') {
          webRedirect('/auth/login');
        } else {
          router.replace('/auth/login' as Href);
        }
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: HEADER_BG },
          headerTintColor: '#fff',
          headerTitleStyle: { color: '#fff', fontSize: 17, fontWeight: '600' },
        }}
      >
        <Stack.Screen name="auth/login" options={{ headerShown: false }} />
        <Stack.Screen name="auth/signup" options={{ headerShown: false }} />
        <Stack.Screen name="auth/forgot" options={{ headerShown: false }} />
        <Stack.Screen name="auth/reset" options={{ headerShown: false }} />
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="c" options={{ headerShown: false }} />
        <Stack.Screen name="stats" options={{ title: 'Collection Stats', headerBackTitle: 'Collection' }} />
        <Stack.Screen name="review" options={{ title: 'Review Suggestions', headerBackTitle: 'Settings' }} />
        <Stack.Screen name="collection/[id]" options={{ title: 'Record Details', headerBackTitle: 'Collection' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy Policy', headerBackTitle: 'Settings' }} />
        <Stack.Screen name="terms" options={{ title: 'Terms of Service', headerBackTitle: 'Settings' }} />
      </Stack>
    </>
  );
}
