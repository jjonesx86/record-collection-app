/**
 * Landing page for password-reset email links (/auth/reset).
 *
 * Supabase redirects here with the recovery tokens in the URL hash; the client
 * (detectSessionInUrl on web) turns them into a signed-in session, after which
 * we can call updateUser({ password }). If the link was expired or already
 * used, Supabase puts an error in the hash instead.
 *
 * _layout.tsx deliberately does not redirect away from this route.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { getSession, updatePassword } from '../../src/services/supabase';
import { colors } from '../../src/theme';

const MIN_LENGTH = 6; // Supabase's default minimum

type Status = 'checking' | 'ready' | 'invalid' | 'done';

/** Error Supabase put in the URL (e.g. expired link), read before the client clears it. */
function linkErrorFromUrl(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(window.location.search);
  const code = params.get('error_code') ?? query.get('error_code');
  const description = params.get('error_description') ?? query.get('error_description');
  if (!code && !description && !params.get('error') && !query.get('error')) return null;
  if (code === 'otp_expired') {
    return 'This reset link has expired or has already been used. Reset links only work once and expire after an hour.';
  }
  return description ? description.replace(/\+/g, ' ') : 'This reset link is not valid.';
}

export default function ResetPasswordScreen() {
  // Read in an effect, not during render: the page is pre-rendered without a
  // URL hash, and reading it during render causes a hydration mismatch.
  const [linkError, setLinkError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const urlError = linkErrorFromUrl();
    if (urlError) {
      setLinkError(urlError);
      setStatus('invalid');
      return;
    }
    let cancelled = false;
    getSession()
      .then(session => { if (!cancelled) setStatus(session ? 'ready' : 'invalid'); })
      .catch(() => { if (!cancelled) setStatus('invalid'); });
    return () => { cancelled = true; };
  }, []);

  const handleSave = async () => {
    if (password.length < MIN_LENGTH) {
      setError(`Password must be at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("The passwords don't match.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updatePassword(password);
      setStatus('done');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update your password.');
    } finally {
      setSaving(false);
    }
  };

  const goToApp = () => {
    // Go through the splash route so the profile (collection name, photo) loads.
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.href = '/';
    } else {
      router.replace('/' as Href);
    }
  };

  let body: React.ReactNode;
  if (status === 'checking') {
    body = <ActivityIndicator color="#fff" size="large" />;
  } else if (status === 'invalid') {
    body = (
      <>
        <View style={styles.header}>
          <Text style={styles.title}>Link not valid</Text>
          <Text style={styles.subtitle}>
            {linkError ?? 'This reset link is invalid or has expired.'} You can request a new one.
          </Text>
        </View>
        <View style={styles.form}>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace('/auth/forgot' as Href)}
            activeOpacity={0.8}
          >
            <Text style={styles.primaryBtnText}>Send a New Link</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.linkBtn} onPress={() => router.replace('/auth/login' as Href)}>
            <Text style={styles.linkText}>Back to <Text style={styles.linkBold}>Sign in</Text></Text>
          </TouchableOpacity>
        </View>
      </>
    );
  } else if (status === 'done') {
    body = (
      <>
        <View style={styles.header}>
          <Text style={styles.title}>Password updated</Text>
          <Text style={styles.subtitle}>You're signed in. Use your new password next time you sign in.</Text>
        </View>
        <TouchableOpacity style={styles.primaryBtn} onPress={goToApp} activeOpacity={0.8}>
          <Text style={styles.primaryBtnText}>Go to My Collection</Text>
        </TouchableOpacity>
      </>
    );
  } else {
    body = (
      <>
        <View style={styles.header}>
          <Text style={styles.title}>Choose a new password</Text>
          <Text style={styles.subtitle}>At least {MIN_LENGTH} characters.</Text>
        </View>
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            placeholder="New password"
            placeholderTextColor={colors.textMuted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="newPassword"
            autoComplete="new-password"
          />
          <TextInput
            style={styles.input}
            placeholder="Confirm new password"
            placeholderTextColor={colors.textMuted}
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            textContentType="newPassword"
            autoComplete="new-password"
            onSubmitEditing={handleSave}
          />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.primaryBtn, saving && styles.btnDisabled]}
            onPress={handleSave}
            disabled={saving}
            activeOpacity={0.8}
          >
            {saving ? (
              <ActivityIndicator color={colors.onAccent} />
            ) : (
              <Text style={styles.primaryBtnText}>Save New Password</Text>
            )}
          </TouchableOpacity>
        </View>
      </>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
          {body}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: 440, alignSelf: 'center', flexGrow: 1, justifyContent: 'center', padding: 24, gap: 32 },
  header: { alignItems: 'center', gap: 12 },
  title: { fontSize: 28, fontWeight: '700', color: '#fff', textAlign: 'center' },
  subtitle: { fontSize: 15, lineHeight: 22, color: 'rgba(255,255,255,0.6)', textAlign: 'center' },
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
  linkBtn: { alignItems: 'center', paddingVertical: 8 },
  linkText: { fontSize: 15, color: 'rgba(255,255,255,0.45)' },
  linkBold: { color: colors.accent, fontWeight: '600' },
});
