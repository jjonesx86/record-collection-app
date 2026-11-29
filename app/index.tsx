import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View, Image } from 'react-native';
import { useCollectionStore } from '../src/store/collectionStore';
import { getCurrentUser, fetchUserProfile } from '../src/services/supabase';
import { colors } from '../src/theme';
import { afterSignInPath } from '../src/services/invite';

function webRedirect(path: string) {
  if (typeof window !== 'undefined') {
    window.location.href = path;
  }
}

async function navigate() {
  try {
    const user = await getCurrentUser();
    if (!user) { webRedirect('/auth/login'); return; }
    try {
      const profile = await fetchUserProfile();
      const { setCollectionName, setProfileImageUri } = useCollectionStore.getState();
      if (profile) {
        setCollectionName(profile.collection_name);
        setProfileImageUri(profile.profile_image_url);
      }
    } catch {
      // proceed even if profile fetch fails
    }
    webRedirect(afterSignInPath());
  } catch {
    webRedirect('/auth/login');
  }
}

/** Entry page: sends you to your collection or to sign in. */
export default function SplashScreen() {
  const navigated = useRef(false);

  useEffect(() => {
    if (navigated.current) return;
    // A password-reset link that fell back to the site root (redirect URL not
    // allowed in Supabase): hand its tokens to the reset page instead of /home.
    if (typeof window !== 'undefined' && /type=recovery/.test(window.location.hash)) {
      navigated.current = true;
      window.location.replace('/auth/reset' + window.location.hash);
      return;
    }
    // Small delay ensures Expo Router is initialised before we navigate
    const timer = setTimeout(() => {
      navigated.current = true;
      navigate();
    }, 500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.appName}>Vinyly</Text>
        <Image
          source={require('../assets/logo-web.jpg')}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={styles.tagline}>Vinyl Collections</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    alignItems: 'center',
  },
  appName: {
    fontSize: 44,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: 2,
    marginBottom: 28,
  },
  logo: {
    width: 160,
    height: 160,
    borderRadius: 36,
  },
  tagline: {
    marginTop: 24,
    fontSize: 15,
    fontWeight: '400',
    color: colors.textMuted,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
});
