import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AdminLockedError, enrollTotp, fetchAdminStatus, fetchTotpFactor, verifyTotp,
} from '../../services/supabase';
import { errorMessage } from '../../services/notify';
import { colors, column, radius, type, SAFE_BOTTOM } from '../../theme';
import { Button, Field, fmtDateTime, Message } from './ui';

/**
 * Wraps every admin page. Shows nothing admin-related unless the database
 * says this account is an admin (app_admins), and asks for the authenticator
 * code when this session isn't unlocked (or the hour is up). Normal sign-in
 * never asks for a code; only this page does.
 */
type Ctx = { until: string | null; relock: () => void; handle: (e: unknown, fallback: string) => string | null };
const AdminCtx = createContext<Ctx>({ until: null, relock: () => {}, handle: () => null });

/** In admin pages: `const { handle } = useAdmin()`; `setError(handle(e, '…'))` relocks on expiry. */
export const useAdmin = () => useContext(AdminCtx);

type State =
  | { kind: 'loading' }
  | { kind: 'not-admin' }
  | { kind: 'locked' }
  | { kind: 'open'; until: string };

export function AdminGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [loadError, setLoadError] = useState<string | null>(null);

  const check = useCallback(async () => {
    try {
      const st = await fetchAdminStatus();
      if (!st.admin) setState({ kind: 'not-admin' });
      else if (st.unlocked_until && new Date(st.unlocked_until).getTime() > Date.now()) setState({ kind: 'open', until: st.unlocked_until });
      else setState({ kind: 'locked' });
    } catch (e) {
      setLoadError(errorMessage(e, 'Could not check admin access.'));
      setState({ kind: 'not-admin' });
    }
  }, []);
  useEffect(() => { check(); }, [check]);

  // Lock again when the hour is up, even if nothing is clicked.
  useEffect(() => {
    if (state.kind !== 'open') return;
    const ms = new Date(state.until).getTime() - Date.now();
    const t = setTimeout(() => setState({ kind: 'locked' }), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [state]);

  const relock = useCallback(() => setState({ kind: 'locked' }), []);
  const handle = useCallback((e: unknown, fallback: string) => {
    if (e instanceof AdminLockedError) { setState({ kind: 'locked' }); return null; }
    return errorMessage(e, fallback);
  }, []);

  if (state.kind === 'open') {
    return <AdminCtx.Provider value={{ until: state.until, relock, handle }}>{children}</AdminCtx.Provider>;
  }
  return (
    <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.inner}>
          {state.kind === 'loading' ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
          ) : state.kind === 'not-admin' ? (
            <>
              <Ionicons name="lock-closed-outline" size={36} color={colors.textMuted} style={styles.icon} />
              <Text style={styles.title}>Admins only</Text>
              <Text style={styles.text}>{loadError ?? 'This page is for the site’s administrator.'}</Text>
            </>
          ) : (
            <Unlock onDone={check} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Enter the code (or set up the authenticator app the first time). */
function Unlock({ onDone }: { onDone: () => void }) {
  const [factor, setFactor] = useState<{ id: string } | null | undefined>(undefined);
  const [setup, setSetup] = useState<{ id: string; qrCode: string; secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchTotpFactor().then(setFactor).catch((e) => { setError(errorMessage(e, 'Could not check your authenticator.')); setFactor(null); });
  }, []);

  const startSetup = async () => {
    setBusy(true); setError(null);
    try { setSetup(await enrollTotp()); } catch (e) { setError(errorMessage(e, 'Could not start the setup.')); }
    finally { setBusy(false); }
  };

  const submit = async () => {
    const id = setup?.id ?? factor?.id;
    if (!id || code.replace(/\D/g, '').length !== 6) { setError('Enter the 6-digit code from your app.'); return; }
    setBusy(true); setError(null);
    try { await verifyTotp(id, code); setCode(''); onDone(); }
    catch (e) { setError(errorMessage(e, 'That code didn’t work.')); }
    finally { setBusy(false); }
  };

  if (factor === undefined) return <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />;

  const codeBox = (
    <>
      <Field
        value={code}
        onChangeText={(t) => setCode(t.replace(/[^\d ]/g, '').slice(0, 7))}
        placeholder="6-digit code"
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        onSubmitEditing={submit}
        style={styles.code}
        accessibilityLabel="Authenticator code"
      />
      <Button label={setup ? 'Confirm and unlock' : 'Unlock admin tools'} kind="primary" onPress={submit} busy={busy} />
    </>
  );

  if (!factor && !setup) {
    return (
      <>
        <Ionicons name="shield-checkmark-outline" size={36} color={colors.accent} style={styles.icon} />
        <Text style={styles.title}>Set up your authenticator</Text>
        <Text style={styles.text}>
          The admin tools need a code from an authenticator app on your phone (Google Authenticator, 1Password,
          Authy, Apple Passwords…). Signing in to Vinyly stays the same: only this page asks for it.
        </Text>
        <Button label="Start setup" kind="primary" onPress={startSetup} busy={busy} />
        <Message error={error} />
      </>
    );
  }

  if (setup) {
    return (
      <>
        <Text style={styles.title}>Scan this with your authenticator app</Text>
        <View style={styles.qrBox}>
          <Image source={{ uri: setup.qrCode }} style={styles.qr} accessibilityLabel="QR code for your authenticator app" />
        </View>
        <Text style={styles.text}>
          On this phone? <Text style={styles.link} onPress={() => Linking.openURL(setup.uri)}>Open in your authenticator app</Text>, or type this key in it:
        </Text>
        <Text selectable style={styles.secret}>{setup.secret}</Text>
        <Text style={styles.hint}>
          Tip: also save it in a second place (a password manager or another device). There are no backup codes; if you
          lose it, the authenticator can be reset from the database.
        </Text>
        <Text style={styles.text}>Then enter the 6-digit code it shows:</Text>
        {codeBox}
        <Message error={error} />
      </>
    );
  }

  return (
    <>
      <Ionicons name="lock-closed-outline" size={36} color={colors.accent} style={styles.icon} />
      <Text style={styles.title}>Unlock admin tools</Text>
      <Text style={styles.text}>Enter the code from your authenticator app. It stays unlocked on this device for an hour.</Text>
      {codeBox}
      <Message error={error} />
    </>
  );
}

/** "Unlocked until 4:05 PM" line for the top of admin pages. */
export function UnlockedNote() {
  const { until } = useAdmin();
  return until ? <Text style={styles.until}>Unlocked until {fmtDateTime(until)}</Text> : null;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, padding: 20 },
  inner: { ...column(460), gap: 12, paddingTop: 20 },
  icon: { alignSelf: 'center' },
  title: { ...type.heading, textAlign: 'center' },
  text: { ...type.secondary, lineHeight: 20, textAlign: 'center' },
  hint: { ...type.caption, lineHeight: 17, textAlign: 'center' },
  link: { color: colors.accent, fontWeight: '700' },
  code: { textAlign: 'center', fontSize: 24, letterSpacing: 6 },
  qrBox: { alignSelf: 'center', backgroundColor: colors.text, padding: 10, borderRadius: radius.md },
  qr: { width: 200, height: 200 },
  secret: { ...type.body, fontFamily: 'monospace', textAlign: 'center', letterSpacing: 1.5, color: colors.accent },
  until: { ...type.caption, textAlign: 'right' },
});
