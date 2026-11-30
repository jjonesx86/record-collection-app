import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Href, router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AlreadyInGroupError, fetchGroupPreview, fetchMyGroup, getCurrentUser, joinGroup } from '../src/services/supabase';
import { clearPendingInvite, inviteCodeFrom, setPendingInvite } from '../src/services/invite';
import { errorMessage } from '../src/services/notify';
import { colors, column, radius, type, webHover, SAFE_BOTTOM } from '../src/theme';
import { Seo } from '../src/components/Seo';

/**
 * Invite link: vinyly.ai/join?code=<code> (a static page with a query param,
 * like /c?u=). Works signed out: shows which group it's for and sends you to
 * sign up or sign in (the code is remembered, see src/services/invite.ts).
 * Signed in: Join, or — already in another group — leave that one and join.
 */
type State =
  | { kind: 'loading' }
  | { kind: 'invalid' }
  | { kind: 'signed-out'; name: string; members: number }
  | { kind: 'ready'; name: string; members: number; current: string | null; already: boolean };

export default function JoinScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Read the code after mount: the page is pre-rendered without the URL. The
  // router's params come first: after an in-app redirect (sign in → here) the
  // address bar may not show the query yet when this runs.
  useEffect(() => {
    const raw = (typeof params.code === 'string' && params.code) || (typeof window !== 'undefined' ? window.location.search : '');
    const c = inviteCodeFrom(raw);
    setState({ kind: 'loading' });
    setCode(c);
    if (!c) { setState({ kind: 'invalid' }); return; }
    (async () => {
      try {
        const [preview, user] = await Promise.all([fetchGroupPreview(c), getCurrentUser()]);
        if (!preview) { clearPendingInvite(); setState({ kind: 'invalid' }); return; }
        if (!user) { setPendingInvite(c); setState({ kind: 'signed-out', ...preview }); return; }
        const mine = await fetchMyGroup();
        setState({ kind: 'ready', ...preview, current: mine?.name ?? null, already: !!mine && mine.name === preview.name && mine.invite_code === c });
      } catch (e) {
        setError(errorMessage(e, 'Could not open this invite.'));
        setState({ kind: 'invalid' });
      }
    })();
  }, [params.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const join = async (switchGroups: boolean) => {
    if (!code) return;
    setBusy(true);
    setError(null);
    try {
      await joinGroup(code, switchGroups);
      clearPendingInvite();
      router.replace('/explore' as Href);
    } catch (e) {
      if (e instanceof AlreadyInGroupError && state.kind === 'ready') {
        setState({ ...state, current: e.currentGroup });
      } else {
        setError(errorMessage(e, 'Could not join the group.'));
      }
    } finally {
      setBusy(false);
    }
  };

  const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

  return (
    <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
      <Seo title="Join a group on Vinyly" description="You’ve been invited to share record collections on Vinyly." path="/join" noindex />
      <View style={styles.inner}>
        <View style={styles.iconCircle}>
          <Ionicons name="people" size={30} color={colors.accent} />
        </View>

        {state.kind === 'loading' ? (
          <ActivityIndicator color={colors.accent} />
        ) : state.kind === 'invalid' ? (
          <>
            <Text style={styles.title}>This invite link doesn't work</Text>
            <Text style={styles.text}>It may have been reset, or the group was deleted. Ask the person who sent it for a new one.</Text>
            <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => router.replace('/' as Href)} accessibilityRole="button">
              <Text style={styles.btnSecondaryText}>Go to Vinyly</Text>
            </TouchableOpacity>
          </>
        ) : state.kind === 'signed-out' ? (
          <>
            <Text style={styles.title}>Join {state.name}</Text>
            <Text style={styles.text}>
              You're invited to join {state.name} ({people(state.members)}) on Vinyly, where you can see each other's
              record collections and wish lists.
            </Text>
            <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={() => router.push('/auth/signup' as Href)} accessibilityRole="button">
              <Text style={styles.btnPrimaryText}>Create an account</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => router.push('/auth/login' as Href)} accessibilityRole="button">
              <Text style={styles.btnSecondaryText}>I have an account: sign in</Text>
            </TouchableOpacity>
          </>
        ) : state.already ? (
          <>
            <Text style={styles.title}>You're in {state.name}</Text>
            <Text style={styles.text}>You're already a member of this group.</Text>
            <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={() => { clearPendingInvite(); router.replace('/explore' as Href); }} accessibilityRole="button">
              <Text style={styles.btnPrimaryText}>See the group's collections</Text>
            </TouchableOpacity>
          </>
        ) : state.current ? (
          <>
            <Text style={styles.title}>Join {state.name}?</Text>
            <Text style={styles.text}>
              You're in {state.current}. You can be in one group at a time, so joining {state.name} means leaving {state.current}:
              you'll stop seeing each other's collections. Your records stay yours.
            </Text>
            <TouchableOpacity style={[styles.btn, styles.btnPrimary]} disabled={busy} onPress={() => join(true)} accessibilityRole="button">
              {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Leave {state.current} and join</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => { clearPendingInvite(); router.replace('/home' as Href); }} accessibilityRole="button">
              <Text style={styles.btnSecondaryText}>Stay in {state.current}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <Text style={styles.title}>Join {state.name}?</Text>
            <Text style={styles.text}>
              {state.name} has {people(state.members)}. Everyone in the group sees each other's record collections and wish lists.
            </Text>
            <TouchableOpacity style={[styles.btn, styles.btnPrimary]} disabled={busy} onPress={() => join(false)} accessibilityRole="button">
              {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Join {state.name}</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => { clearPendingInvite(); router.replace('/home' as Href); }} accessibilityRole="button">
              <Text style={styles.btnSecondaryText}>Not now</Text>
            </TouchableOpacity>
          </>
        )}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  inner: { ...column(460), flex: 1, padding: 24, gap: 14, justifyContent: 'center', alignItems: 'stretch' },
  iconCircle: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentSoft,
    alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 4,
  },
  title: { ...type.title, textAlign: 'center' },
  text: { ...type.secondary, fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 6 },
  btn: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 16, minHeight: 48, ...webHover },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
  btnSecondary: { backgroundColor: colors.cardRaised },
  btnSecondaryText: { color: colors.text, fontSize: 16, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 14, textAlign: 'center' },
});
