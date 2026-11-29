import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Href, router, useLocalSearchParams, useNavigation } from 'expo-router';
import { HeaderBack } from '../src/components/HeaderBack';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Thumb } from '../src/components/Thumb';
import {
  collectionHref, createGroup, deleteGroup, fetchMyGroup, getCurrentUser, Group, GroupMember, inviteUrl,
  joinGroup, leaveGroup, removeGroupMember, renameGroup, resetGroupInvite, transferGroupOwnership,
} from '../src/services/supabase';
import { inviteCodeFrom } from '../src/services/invite';
import { confirmThen, errorMessage } from '../src/services/notify';
import { colors, column, radius, type, webHover, SAFE_BOTTOM } from '../src/theme';

/**
 * Settings → Group (Nov 2026). Collections are private; the people in your
 * group see each other's collections and wish lists. One group per person.
 * Anyone in the group can invite (link, copy, share, QR code); the owner
 * can also rename, remove people, hand over ownership, reset the invite
 * link and delete the group. Everyone can leave.
 */
export default function GroupScreen() {
  // /group?welcome=1: right after creating an account (the welcome step).
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  const isWelcome = welcome === '1';
  const navigation = useNavigation();
  // The welcome step opens from the confirmation email with no history:
  // back (and "Go to my collection") lead to the Collection tab, not Settings.
  useEffect(() => {
    if (isWelcome) navigation.setOptions({ title: 'Welcome', headerLeft: () => <HeaderBack fallback="/home" /> });
  }, [isWelcome, navigation]);
  const [group, setGroup] = useState<Group | null | undefined>(undefined); // undefined = loading
  const [myId, setMyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [g, u] = await Promise.all([fetchMyGroup(), getCurrentUser()]);
      setMyId(u?.id ?? null);
      setGroup(g);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, 'Could not load your group.'));
      setGroup((g) => (g === undefined ? null : g));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  /** Run a group action, show its error inline, keep the screen in sync. */
  const run = async (fn: () => Promise<Group | null | void>, done?: string) => {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const g = await fn();
      if (g !== undefined) setGroup(g);
      else await load();
      if (done) setStatus(done);
    } catch (e) {
      setError(errorMessage(e, 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  if (group === undefined) {
    return (
      <SafeAreaView style={[styles.container, styles.centered]} edges={SAFE_BOTTOM}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.inner}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {status ? <Text style={styles.status}>{status}</Text> : null}
          {group ? (
            <InGroup group={group} myId={myId} busy={busy} run={run} />
          ) : (
            <NoGroup busy={busy} run={run} welcome={isWelcome} />
          )}
          {isWelcome && group ? (
            <TouchableOpacity style={[styles.btn, styles.btnPrimary, styles.done]} onPress={() => router.replace('/home' as Href)} accessibilityRole="button">
              <Text style={styles.btnPrimaryText}>Go to my collection</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type Run = (fn: () => Promise<Group | null | void>, done?: string) => Promise<void>;

// ── Not in a group: create one or join with an invite ───────────────────────
function NoGroup({ busy, run, welcome }: { busy: boolean; run: Run; welcome: boolean }) {
  const [name, setName] = useState('');
  const [invite, setInvite] = useState('');
  const code = inviteCodeFrom(invite);
  return (
    <>
      {welcome ? <Text style={styles.welcome}>Welcome to Vinyly!</Text> : null}
      <Text style={styles.intro}>
        A group is the people you share your collection with, like family and friends. Everyone in a group sees each
        other's collections and wish lists. Nobody else can.
      </Text>

      <Text style={styles.sectionLabel}>CREATE A GROUP</Text>
      <View style={styles.card}>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="e.g. Smith Family & Friends"
          placeholderTextColor={colors.textMuted}
          maxLength={60}
          accessibilityLabel="Group name"
        />
        <TouchableOpacity
          style={[styles.btn, styles.btnPrimary, (!name.trim() || busy) && styles.btnDisabled]}
          disabled={!name.trim() || busy}
          onPress={() => run(() => createGroup(name), 'Group created. Invite people with the link below.')}
          accessibilityRole="button"
        >
          <Text style={styles.btnPrimaryText}>Create group</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionLabel}>JOIN A GROUP</Text>
      <View style={styles.card}>
        <Text style={styles.help}>Got an invite link? Open it, or paste it (or its code) here.</Text>
        <TextInput
          style={styles.input}
          value={invite}
          onChangeText={setInvite}
          placeholder="Invite link or code"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="characters"
          autoCorrect={false}
          accessibilityLabel="Invite link or code"
        />
        <TouchableOpacity
          style={[styles.btn, styles.btnSecondary, (!code || busy) && styles.btnDisabled]}
          disabled={!code || busy}
          onPress={() => run(() => joinGroup(code as string), 'Welcome to the group!')}
          accessibilityRole="button"
        >
          <Text style={styles.btnSecondaryText}>Join</Text>
        </TouchableOpacity>
      </View>

      {welcome ? (
        <TouchableOpacity style={styles.skip} onPress={() => router.replace('/home' as Href)} accessibilityRole="button">
          <Text style={styles.link}>Skip for now: just catalog my records</Text>
          <Text style={styles.help}>You can create or join a group later in Settings.</Text>
        </TouchableOpacity>
      ) : null}
    </>
  );
}

// ── In a group ───────────────────────────────────────────────────────────────
function InGroup({ group, myId, busy, run }: { group: Group; myId: string | null; busy: boolean; run: Run }) {
  const isOwner = !!myId && group.owner_id === myId;
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(group.name);
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const link = inviteUrl(group.invite_code);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const others = group.members.filter((m) => m.user_id !== myId);
  const nextOwner = others[0]; // longest-standing member

  useEffect(() => { setNewName(group.name); }, [group.name]);
  useEffect(() => { setQr(null); }, [group.invite_code]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* shown in the box anyway */ }
  };
  const share = () => {
    navigator.share?.({ title: `Join ${group.name} on Vinyly`, text: `Join ${group.name} on Vinyly to see each other's record collections.`, url: link }).catch(() => {});
  };
  const toggleQr = async () => {
    if (qr) { setQr(null); return; }
    // Loaded only here (keeps it out of every other page).
    const { default: qrcode } = await import('qrcode-generator');
    const q = qrcode(0, 'M');
    q.addData(link);
    q.make();
    setQr(q.createDataURL(6, 2));
  };

  const openMember = (m: GroupMember) =>
    router.push((m.user_id === myId ? '/home' : collectionHref(m.user_id)) as Href);

  return (
    <>
      {/* Name */}
      <View style={styles.hero}>
        {renaming ? (
          <View style={styles.renameRow}>
            <TextInput
              style={[styles.input, styles.flex]}
              value={newName}
              onChangeText={setNewName}
              maxLength={60}
              autoFocus
              accessibilityLabel="Group name"
            />
            <TouchableOpacity
              style={[styles.smallBtn, styles.btnPrimary, (!newName.trim() || busy) && styles.btnDisabled]}
              disabled={!newName.trim() || busy}
              onPress={() => run(() => renameGroup(newName)).then(() => setRenaming(false))}
              accessibilityRole="button"
            >
              <Text style={styles.btnPrimaryText}>Save</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.textBtn} onPress={() => { setRenaming(false); setNewName(group.name); }} accessibilityRole="button">
              <Text style={styles.link}>Cancel</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.nameRow}>
            <Text style={styles.groupName}>{group.name}</Text>
            {isOwner ? (
              <TouchableOpacity onPress={() => setRenaming(true)} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Rename group">
                <Ionicons name="pencil" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>
        )}
        <Text style={styles.sub}>
          {group.members.length} {group.members.length === 1 ? 'person' : 'people'} · everyone here sees each other's collections and wish lists
        </Text>
      </View>

      {/* Invite */}
      <Text style={styles.sectionLabel}>INVITE PEOPLE</Text>
      <View style={styles.card}>
        <Text style={styles.help}>Anyone with this link can join {group.name}.</Text>
        <Text style={styles.linkBox} selectable>{link}</Text>
        <View style={styles.btnRow}>
          <TouchableOpacity style={[styles.btn, styles.btnPrimary, styles.flex]} onPress={copy} accessibilityRole="button">
            <Text style={styles.btnPrimaryText}>{copied ? 'Copied!' : 'Copy link'}</Text>
          </TouchableOpacity>
          {canShare ? (
            <TouchableOpacity style={[styles.btn, styles.btnSecondary, styles.flex]} onPress={share} accessibilityRole="button">
              <Text style={styles.btnSecondaryText}>Share</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={[styles.btn, styles.btnSecondary, styles.flex]} onPress={toggleQr} accessibilityRole="button">
            <Text style={styles.btnSecondaryText}>{qr ? 'Hide QR code' : 'QR code'}</Text>
          </TouchableOpacity>
        </View>
        {qr ? (
          <View style={styles.qrWrap}>
            <Image source={{ uri: qr }} style={styles.qr} accessibilityLabel="QR code for the invite link" />
            <Text style={styles.help}>Scan with a phone camera to join.</Text>
          </View>
        ) : null}
        {isOwner ? (
          <TouchableOpacity
            style={styles.textBtn}
            disabled={busy}
            onPress={() => confirmThen(
              'Reset the invite link?',
              'The current link and code stop working. People already in the group stay in it.',
              'Reset',
              () => run(resetGroupInvite, 'New invite link ready. The old one no longer works.'),
            )}
            accessibilityRole="button"
          >
            <Text style={styles.link}>Reset invite link</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Members */}
      <Text style={styles.sectionLabel}>MEMBERS</Text>
      <View style={styles.group}>
        {group.members.map((m, i) => {
          const owner = m.user_id === group.owner_id;
          const canManage = isOwner && m.user_id !== myId;
          return (
            <View key={m.user_id} style={i > 0 && styles.rowDivider}>
              <View style={styles.member}>
                <TouchableOpacity style={styles.memberMain} onPress={() => openMember(m)} accessibilityRole="link">
                  {m.profile_image_url
                    ? <Thumb uri={m.profile_image_url} size={40} style={styles.avatar} />
                    : <View style={[styles.avatar, styles.avatarEmpty]}><Ionicons name="disc-outline" size={20} color={colors.textMuted} /></View>}
                  <View style={styles.flex}>
                    <Text style={styles.memberName} numberOfLines={1}>{m.collection_name}</Text>
                    <Text style={styles.memberMeta}>{m.albums} {m.albums === 1 ? 'album' : 'albums'}</Text>
                  </View>
                  {owner ? <Text style={styles.badge}>Owner</Text> : null}
                </TouchableOpacity>
                {canManage ? (
                  <TouchableOpacity
                    onPress={() => setMenuFor(menuFor === m.user_id ? null : m.user_id)}
                    style={styles.iconBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Manage ${m.collection_name}`}
                  >
                    <Ionicons name="ellipsis-horizontal" size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                ) : null}
              </View>
              {canManage && menuFor === m.user_id ? (
                <View style={styles.memberActions}>
                  <TouchableOpacity
                    style={[styles.smallBtn, styles.btnSecondary]}
                    disabled={busy}
                    onPress={() => confirmThen(
                      `Make ${m.collection_name} the owner?`,
                      'They can then rename the group, remove people and reset the invite link. You stay in the group.',
                      'Make owner',
                      () => run(() => transferGroupOwnership(m.user_id), `${m.collection_name} is now the owner.`),
                    )}
                    accessibilityRole="button"
                  >
                    <Text style={styles.btnSecondaryText}>Make owner</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.smallBtn, styles.btnDanger]}
                    disabled={busy}
                    onPress={() => confirmThen(
                      `Remove ${m.collection_name}?`,
                      "They'll stop seeing the group's collections, and you'll stop seeing theirs. Nobody's records are deleted.",
                      'Remove',
                      () => run(() => removeGroupMember(m.user_id), `${m.collection_name} was removed.`).then(() => setMenuFor(null)),
                    )}
                    accessibilityRole="button"
                  >
                    <Text style={styles.btnDangerText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {/* Leave / delete */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.btn, styles.btnSecondary]}
          disabled={busy}
          onPress={() => confirmThen(
            `Leave ${group.name}?`,
            "You'll stop seeing their collections, and they'll stop seeing yours. Your records stay yours."
              + (isOwner && nextOwner ? ` ${nextOwner.collection_name} becomes the owner.` : '')
              + (others.length === 0 ? ' You are the last person, so the group will be deleted.' : ''),
            'Leave',
            () => run(leaveGroup, `You left ${group.name}.`),
          )}
          accessibilityRole="button"
        >
          <Text style={styles.btnSecondaryText}>Leave group</Text>
        </TouchableOpacity>
        {isOwner ? (
          <TouchableOpacity
            style={[styles.btn, styles.btnDanger]}
            disabled={busy}
            onPress={() => confirmThen(
              `Delete ${group.name}?`,
              'Everyone is removed from the group and the invite link stops working. Nobody\'s records are deleted.',
              'Delete group',
              () => run(deleteGroup, 'The group was deleted.'),
            )}
            accessibilityRole="button"
          >
            <Text style={styles.btnDangerText}>Delete group</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  centered: { alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingBottom: 40 },
  inner: { ...column(), paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  flex: { flex: 1 },
  intro: { ...type.secondary, lineHeight: 20, marginBottom: 6 },
  welcome: { ...type.title },
  done: { marginTop: 8 },
  skip: { alignItems: 'center', gap: 4, marginTop: 18, paddingVertical: 8, ...webHover },
  error: { color: colors.danger, fontSize: 14 },
  status: { color: colors.success, fontSize: 14 },
  sectionLabel: { ...type.section, marginTop: 12 },
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: 14, gap: 10 },
  help: { ...type.secondary },
  input: {
    backgroundColor: colors.bg, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.borderStrong,
    color: colors.text, fontSize: 16, paddingVertical: 10, paddingHorizontal: 12,
  },
  btnRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  btn: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 14, ...webHover },
  smallBtn: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 14, ...webHover },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: { color: colors.onAccent, fontSize: 15, fontWeight: '700' },
  btnSecondary: { backgroundColor: colors.cardRaised },
  btnSecondaryText: { color: colors.text, fontSize: 15, fontWeight: '700' },
  btnDanger: { backgroundColor: colors.dangerSoft },
  btnDangerText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
  btnDisabled: { opacity: 0.45 },
  textBtn: { alignSelf: 'flex-start', paddingVertical: 4, ...webHover },
  link: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  linkBox: {
    backgroundColor: colors.bg, borderRadius: radius.sm, paddingVertical: 10, paddingHorizontal: 12,
    color: colors.textSecondary, fontSize: 13, fontFamily: 'ui-monospace, Menlo, monospace',
  },
  qrWrap: { alignItems: 'center', gap: 8, paddingTop: 4 },
  qr: { width: 220, height: 220, borderRadius: 8, backgroundColor: '#fff' },
  hero: { gap: 4, paddingVertical: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  renameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  groupName: { ...type.title, flexShrink: 1 },
  sub: { ...type.secondary },
  iconBtn: { padding: 8, ...webHover },
  group: { backgroundColor: colors.card, borderRadius: radius.md, overflow: 'hidden' },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  member: { flexDirection: 'row', alignItems: 'center', paddingRight: 6 },
  memberMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, ...webHover },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarEmpty: { backgroundColor: colors.placeholder, alignItems: 'center', justifyContent: 'center' },
  memberName: { ...type.cardTitle, fontSize: 15 },
  memberMeta: { ...type.caption },
  badge: {
    color: colors.gold, fontSize: 12, fontWeight: '700', backgroundColor: colors.goldSoft,
    borderRadius: radius.pill, paddingVertical: 3, paddingHorizontal: 8, overflow: 'hidden',
  },
  memberActions: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingBottom: 12, justifyContent: 'flex-end' },
  footer: { gap: 10, marginTop: 18 },
});
