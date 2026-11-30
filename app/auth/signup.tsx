import React, { useState } from 'react';
import {
  Image,
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signUp } from '../../src/services/supabase';
import { colors } from '../../src/theme';
import { AuthShell, PasswordField } from '../../src/components/AuthShell';
import { Captcha, captchaMessage } from '../../src/components/Captcha';
import { afterSignUpPath } from '../../src/services/invite';
import { errorMessage } from '../../src/services/notify';
import { Seo } from '../../src/components/Seo';

export default function SignupScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Supabase sent a confirmation email (email confirmation is on): no session yet.
  const [checkEmail, setCheckEmail] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);

  const handleCreateAccount = async () => {
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { session } = await signUp(email.trim(), password, captcha, afterSignUpPath());
      if (session) {
        // Signed in: the invite they came from, else their (empty) Collection.
        // (A full page load, so the app starts with the new session.)
        if (typeof window !== 'undefined') window.location.href = afterSignUpPath();
        else router.replace(afterSignUpPath() as Href);
      } else {
        setCheckEmail(true);
      }
    } catch (e) {
      setError(captchaMessage(e) ?? errorMessage(e, 'Sign up failed.'));
      setCaptchaReset((n) => n + 1); // a captcha token works once
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <Seo title="Create your free account · Vinyly" description="Sign up for Vinyly: catalog your vinyl records by scanning barcodes, keep a wish list and share your collection with family and friends." path="/auth/signup" />
      <View style={styles.inner}>
        <View style={styles.header}>
          <Image source={require('../../assets/logo-web.jpg')} style={styles.logo} resizeMode="contain" />
          <Text style={styles.title}>Create Account</Text>
          <Text style={styles.subtitle}>Start your record collection</Text>
        </View>

        {checkEmail ? (
          <View style={styles.form}>
            <Text style={styles.checkTitle}>Check your email</Text>
            <Text style={styles.checkText}>
              We sent a link to {email.trim()}. Open it to confirm your address and sign in. (Check your spam folder if
              it's not there in a minute.)
            </Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => router.replace('/auth/login' as Href)} activeOpacity={0.8}>
              <Text style={styles.primaryBtnText}>Back to Sign In</Text>
            </TouchableOpacity>
          </View>
        ) : (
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
            textContentType="newPassword"
          />
          <PasswordField
            style={styles.input}
            placeholder="Confirm Password"
            placeholderTextColor={colors.textMuted}
            value={confirm}
            onChangeText={setConfirm}
            textContentType="newPassword"
          />

          <Captcha onToken={setCaptcha} resetKey={captchaReset} />
          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.primaryBtn, loading && styles.btnDisabled]}
            onPress={handleCreateAccount}
            disabled={loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color={colors.onAccent} />
            ) : (
              <Text style={styles.primaryBtnText}>Create Account</Text>
            )}
          </TouchableOpacity>
        </View>
        )}

        <TouchableOpacity
          style={styles.linkBtn}
          onPress={() => router.back()}
        >
          <Text style={styles.linkText}>
            Already have an account? <Text style={styles.linkBold}>Sign in</Text>
          </Text>
        </TouchableOpacity>      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  inner: { gap: 24 },
  logo: { width: 56, height: 56, borderRadius: 14, marginBottom: 8 },

  header: { alignItems: 'center', gap: 8 },
  vinyl: { fontSize: 56 },
  title: { fontSize: 28, fontWeight: '700', color: '#fff' },
  subtitle: { fontSize: 15, color: colors.textMuted },

  form: { gap: 12 },
  input: {
    backgroundColor: colors.bg,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
  },
  errorText: { fontSize: 14, color: colors.danger, textAlign: 'center' },
  checkTitle: { fontSize: 20, fontWeight: '700', color: colors.text, textAlign: 'center' },
  checkText: { fontSize: 15, lineHeight: 21, color: colors.textSecondary, textAlign: 'center' },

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
  linkText: { fontSize: 15, color: colors.textMuted },
  linkBold: { color: colors.accent, fontWeight: '600' },
});
