import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams, Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { requestPasswordReset } from '../../src/services/supabase';
import { colors } from '../../src/theme';
import { AuthShell, PasswordField } from '../../src/components/AuthShell';
import { Captcha, captchaEnabled } from '../../src/components/Captcha';
import { errorMessage } from '../../src/services/notify';

export default function ForgotPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);

  const handleSend = async () => {
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Please enter the email you signed up with.');
      return;
    }
    if (captchaEnabled && !captcha) {
      setError('Please wait for the security check below, then try again.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await requestPasswordReset(trimmed, captcha);
      setSent(true);
    } catch (e) {
      setError(errorMessage(e, 'Could not send the reset email.'));
    } finally {
      setLoading(false);
      setCaptchaReset((n) => n + 1); // a captcha token works once
    }
  };

  const backToLogin = () => router.replace('/auth/login' as Href);

  return (
    <AuthShell>
      <View style={styles.inner}>
          <View style={styles.header}>
            <Text style={styles.title}>Reset your password</Text>
            <Text style={styles.subtitle}>
              {sent
                ? `If an account exists for ${email.trim()}, a link to reset your password is on its way. Check your inbox (and spam folder).`
                : "Enter your email and we'll send you a link to choose a new password."}
            </Text>
          </View>

          {sent ? (
            <View style={styles.form}>
              <TouchableOpacity style={styles.primaryBtn} onPress={backToLogin} activeOpacity={0.8}>
                <Text style={styles.primaryBtnText}>Back to Sign In</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.linkBtn} onPress={() => setSent(false)}>
                <Text style={styles.linkText}>Didn't get it? <Text style={styles.linkBold}>Try again</Text></Text>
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
                onSubmitEditing={handleSend}
              />

              <Captcha onToken={setCaptcha} resetKey={captchaReset} />
              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <TouchableOpacity
                style={[styles.primaryBtn, loading && styles.btnDisabled]}
                onPress={handleSend}
                disabled={loading}
                activeOpacity={0.8}
              >
                {loading ? (
                  <ActivityIndicator color={colors.onAccent} />
                ) : (
                  <Text style={styles.primaryBtnText}>Send Reset Link</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity style={styles.linkBtn} onPress={backToLogin}>
                <Text style={styles.linkText}>Remembered it? <Text style={styles.linkBold}>Sign in</Text></Text>
              </TouchableOpacity>
            </View>
          )}      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  inner: { gap: 24 },
  header: { alignItems: 'center', gap: 12 },
  title: { fontSize: 28, fontWeight: '700', color: '#fff', textAlign: 'center' },
  subtitle: { fontSize: 15, lineHeight: 22, color: 'rgba(255,255,255,0.6)', textAlign: 'center' },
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
