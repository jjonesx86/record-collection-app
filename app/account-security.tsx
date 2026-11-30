import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getCurrentUser, updateEmail, updatePassword } from '../src/services/supabase';
import { errorMessage } from '../src/services/notify';
import { colors, column, radius, type, webHover, SAFE_BOTTOM } from '../src/theme';

/**
 * Settings → Account → Email & password. Moved off the main Settings page
 * (Nov 30 2026) so three text boxes don't sit there all the time.
 */
export default function AccountSecurityScreen() {
  const [email, setEmail] = useState('');
  const [currentEmail, setCurrentEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState<'email' | 'password' | null>(null);
  const [msg, setMsg] = useState<{ text: string; error: boolean; where: 'email' | 'password' } | null>(null);

  useEffect(() => {
    getCurrentUser().then((u) => { if (u?.email) { setEmail(u.email); setCurrentEmail(u.email); } }).catch(() => {});
  }, []);

  const saveEmail = async () => {
    const next = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) { setMsg({ text: 'Enter a valid email address.', error: true, where: 'email' }); return; }
    setBusy('email'); setMsg(null);
    try {
      await updateEmail(next);
      setMsg({ text: `Check ${next} for a link to confirm the change.`, error: false, where: 'email' });
    } catch (e) {
      setMsg({ text: errorMessage(e, 'Could not change your email.'), error: true, where: 'email' });
    } finally { setBusy(null); }
  };

  const savePassword = async () => {
    if (pw.length < 6) { setMsg({ text: 'Use at least 6 characters.', error: true, where: 'password' }); return; }
    if (pw !== pw2) { setMsg({ text: 'The two passwords don’t match.', error: true, where: 'password' }); return; }
    setBusy('password'); setMsg(null);
    try {
      await updatePassword(pw);
      setPw(''); setPw2('');
      setMsg({ text: 'Password changed.', error: false, where: 'password' });
    } catch (e) {
      setMsg({ text: errorMessage(e, 'Could not change your password.'), error: true, where: 'password' });
    } finally { setBusy(null); }
  };

  const note = (where: 'email' | 'password') =>
    msg?.where === where ? <Text style={[styles.note, msg.error && styles.noteError]}>{msg.text}</Text> : null;

  return (
    <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>EMAIL</Text>
        <View style={styles.card}>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            accessibilityLabel="Email address"
          />
          <TouchableOpacity
            style={[styles.btn, (busy === 'email' || email.trim() === currentEmail) && styles.btnOff]}
            onPress={saveEmail}
            disabled={busy === 'email' || email.trim() === currentEmail}
            accessibilityRole="button"
          >
            <Text style={styles.btnText}>{busy === 'email' ? 'Saving…' : 'Change email'}</Text>
          </TouchableOpacity>
        </View>
        {note('email')}

        <Text style={styles.label}>PASSWORD</Text>
        <View style={styles.card}>
          <TextInput
            style={styles.input}
            value={pw}
            onChangeText={setPw}
            placeholder="New password"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            textContentType="newPassword"
            accessibilityLabel="New password"
          />
          <TextInput
            style={styles.input}
            value={pw2}
            onChangeText={setPw2}
            placeholder="New password again"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            textContentType="newPassword"
            accessibilityLabel="New password again"
            onSubmitEditing={savePassword}
          />
          <TouchableOpacity
            style={[styles.btn, (busy === 'password' || !pw) && styles.btnOff]}
            onPress={savePassword}
            disabled={busy === 'password' || !pw}
            accessibilityRole="button"
          >
            <Text style={styles.btnText}>{busy === 'password' ? 'Saving…' : 'Change password'}</Text>
          </TouchableOpacity>
        </View>
        {note('password')}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { ...column(), padding: 16, paddingBottom: 48 },
  label: { ...type.section, marginTop: 20, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: 14, gap: 10 },
  input: {
    fontSize: 16, color: colors.text, backgroundColor: colors.bg, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 11,
  },
  btn: { backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center', ...webHover },
  btnOff: { opacity: 0.4 },
  btnText: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
  note: { ...type.caption, color: colors.success, marginTop: 8, marginLeft: 4 },
  noteError: { color: colors.danger },
});
