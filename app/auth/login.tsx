import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, Href } from 'expo-router';
import { signIn, fetchUserProfile } from '../../src/services/supabase';
import { useCollectionStore } from '../../src/store/collectionStore';
import { colors, radius, type } from '../../src/theme';
import { AuthShell, PasswordField } from '../../src/components/AuthShell';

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
    <AuthShell pitch>
      <View style={styles.header}>
        <Image source={require('../../assets/logo-web.jpg')} style={styles.logo} resizeMode="contain" />
        <Text style={styles.appName}>Vinyly</Text>
        <Text style={styles.tagline}>Your vinyl, catalogued & shared</Text>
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
        <PasswordField
          style={styles.input}
          placeholder="Password"
          placeholderTextColor={colors.textMuted}
          value={password}
          onChangeText={setPassword}
          textContentType="password"
          onSubmitEditing={handleSignIn}
          returnKeyType="go"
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
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', marginBottom: 22 },
  logo: { width: 72, height: 72, borderRadius: 18 },
  appName: { marginTop: 12, fontSize: 30, fontWeight: '800', color: colors.text, letterSpacing: 1 },
  tagline: { marginTop: 4, ...type.secondary },

  form: { gap: 12 },
  input: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
  },
  forgotBtn: { alignSelf: 'flex-end', paddingVertical: 2 },
  forgotText: { fontSize: 14, color: colors.accent, fontWeight: '600' },
  errorText: { fontSize: 14, color: colors.danger, textAlign: 'center' },

  primaryBtn: { backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: 15, alignItems: 'center', marginTop: 4 },
  primaryBtnText: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
  btnDisabled: { opacity: 0.5 },

  linkBtn: { alignItems: 'center', marginTop: 20 },
  linkText: { fontSize: 15, color: colors.textSecondary },
  linkBold: { color: colors.accent, fontWeight: '700' },
});
