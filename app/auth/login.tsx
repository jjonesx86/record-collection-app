import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signIn, fetchUserProfile } from '../../src/services/supabase';
import { useCollectionStore } from '../../src/store/collectionStore';
import { colors } from '../../src/theme';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      if (Platform.OS !== 'web') {
        try {
          const profile = await fetchUserProfile();
          if (profile) {
            useCollectionStore.getState().setCollectionName(profile.collection_name);
            useCollectionStore.getState().setProfileImageUri(profile.profile_image_url);
          }
        } catch { /* proceed */ }
        router.replace('/home' as Href);
      }
      // Web: leave loading=true until _layout.tsx SIGNED_IN event navigates (and fetches profile)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed.');
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.inner}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text style={styles.appName}>Vinyly</Text>
            <Image
              source={require('../../assets/logo-web.jpg')}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.tagline}>Family Vinyl Collections</Text>
          </View>

          <View style={styles.form}>
            <TextInput
              style={styles.input}
              placeholder="Email"
              placeholderTextColor={colors.textMuted}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoCorrect={false}
              textContentType="emailAddress"
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor={colors.textMuted}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              textContentType="password"
            />

            <TouchableOpacity
              style={styles.forgotBtn}
              onPress={() =>
                router.push({ pathname: '/auth/forgot', params: email.trim() ? { email: email.trim() } : {} } as Href)
              }
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <TouchableOpacity
              style={[styles.primaryBtn, loading && styles.btnDisabled]}
              onPress={handleSignIn}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator color={colors.onAccent} />
              ) : (
                <Text style={styles.primaryBtnText}>Sign In</Text>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.linkBtn}
            onPress={() => router.push('/auth/signup' as Href)}
          >
            <Text style={styles.linkText}>
              Don't have an account?{'  '}
              <Text style={styles.linkBold}>Create one</Text>
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: 440, alignSelf: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 40,
  },

  header: { alignItems: 'center' },
  appName: {
    fontSize: 44,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: 2,
    marginBottom: 20,
  },
  logo: {
    width: 120,
    height: 120,
    borderRadius: 27,
  },
  tagline: {
    marginTop: 20,
    fontSize: 13,
    color: 'rgba(255,255,255,0.45)',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },

  form: { gap: 12 },
  input: {
    backgroundColor: colors.card,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
  },
  forgotBtn: { alignSelf: 'flex-end', paddingVertical: 4 },
  forgotText: { fontSize: 14, color: colors.accent, fontWeight: '500' },
  errorText: { fontSize: 14, color: colors.danger, textAlign: 'center' },

  primaryBtn: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
  btnDisabled: { opacity: 0.5 },

  linkBtn: { alignItems: 'center' },
  linkText: { fontSize: 15, color: 'rgba(255,255,255,0.45)' },
  linkBold: { color: colors.accent, fontWeight: '600' },
});
