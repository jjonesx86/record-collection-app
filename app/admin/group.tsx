import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Href, router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { adminRpc, inviteUrl } from '../../src/services/supabase';
import { confirmThen } from '../../src/services/notify';
import { AdminGate, UnlockedNote, useAdmin } from '../../src/components/admin/AdminGate';
import { Badge, Button, Field, fmtDate, Message, Row, Section, s } from '../../src/components/admin/ui';
import type { AdminGroup, AdminUser } from '../../src/components/admin/types';
import { colors, column, radius, type, webHover, SAFE_BOTTOM } from '../../src/theme';

/** /admin/group?id=<group id>: rename, owner, members, invite link, delete. */
export default function AdminGroupScreen() {
  return (
    <AdminGate>
      <GroupPage />
    </AdminGate>
  );
}

function GroupPage() {
  const { id: rawId } = useLocalSearchParams<{ id?: string }>();
  const [id, setId] = useState<string | null>(null);
  const { handle } = useAdmin();
  const [groups, setGroups] = useState<AdminGroup[] | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ error?: string | null; status?: string | null }>({});
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setId((typeof rawId === 'string' && rawId) || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('id') : null));
  }, [rawId]);

  const load = useCallback(async () => {
    try {
      const [gs, us] = await Promise.all([adminRpc<AdminGroup[]>('admin_groups'), adminRpc<AdminUser[]>('admin_users', { p_search: null })]);
      setGroups(gs); setUsers(us);
    } catch (e) { setMsg({ error: handle(e, 'Could not load this group.') }); }
  }, [handle]);
  useEffect(() => { load(); }, [load]);

  const g = groups?.find((x) => x.id === id) ?? null;
  useEffect(() => { if (g) setName(g.name); }, [g?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key); setMsg({});
    try { await fn(); setMsg({ status: done }); await load(); }
    catch (e) { setMsg({ error: handle(e, 'That didn’t work.') }); }
    finally { setBusy(null); }
  };

  const candidates = useMemo(() => {
    const t = q.trim().toLowerCase();
    return users.filter((u) => u.group_id !== id && (!t || [u.email, u.collection_name].some((x) => x?.toLowerCase().includes(t)))).slice(0, 30);
  }, [users, q, id]);

  if (!groups) return <Shell><Message {...msg} />{!msg.error ? <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} /> : null}</Shell>;
  if (!g) {
    return (
      <Shell>
        <Message {...msg} />
        <Text style={[type.secondary, { marginTop: 30, textAlign: 'center' }]}>This group no longer exists.</Text>
        <Button label="Back to admin" onPress={() => router.replace('/admin' as Href)} style={{ marginTop: 16 }} />
      </Shell>
    );
  }
  const link = inviteUrl(g.invite_code);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* shown anyway */ }
  };

  return (
    <Shell>
      <Text style={[type.heading, { marginTop: 8 }]}>{g.name}</Text>
      <Text style={type.caption}>Created {fmtDate(g.created_at)} · {g.members.length} {g.members.length === 1 ? 'person' : 'people'}</Text>
      <Message {...msg} />

      <Section title="Name">
        <View style={[s.pad, styles.line]}>
          <Field value={name} onChangeText={setName} style={{ flex: 1 }} />
          <Button small kind="primary" label="Save" disabled={!name.trim() || name.trim() === g.name} busy={busy === 'rename'}
            onPress={() => run('rename', () => adminRpc('admin_rename_group', { p_group: g.id, p_name: name.trim() }), 'Group renamed.')} />
        </View>
      </Section>

      <Section title="Invite link" footer="Resetting makes the old link stop working.">
        <View style={s.pad}>
          <Text selectable style={[type.secondary, { color: colors.text }]}>{link}</Text>
          <View style={s.buttons}>
            <Button small label={copied ? 'Copied!' : 'Copy'} onPress={copy} />
            <Button small kind="danger" label="Reset link" busy={busy === 'reset'}
              onPress={() => confirmThen('Reset the invite link?', 'The old link stops working.', 'Reset',
                () => run('reset', () => adminRpc('admin_reset_group_invite', { p_group: g.id }), 'New invite link made.'))} />
          </View>
        </View>
      </Section>

      <Section title="Members">
        {g.members.map((m, i) => {
          const owner = m.user_id === g.owner_id;
          return (
            <View key={m.user_id} style={[styles.member, i === g.members.length - 1 && { borderBottomWidth: 0 }]}>
              <TouchableOpacity style={{ flex: 1, gap: 2 }} onPress={() => router.push({ pathname: '/admin/user', params: { id: m.user_id } } as Href)} accessibilityRole="button">
                <View style={styles.badges}>
                  <Text style={type.cardTitle} numberOfLines={1}>{m.collection_name ?? m.email}</Text>
                  {owner ? <Badge text="owner" tone="accent" /> : null}
                </View>
                <Text style={type.caption} numberOfLines={1}>{m.email} · joined {fmtDate(m.joined_at)}</Text>
              </TouchableOpacity>
              {!owner ? (
                <View style={styles.memberBtns}>
                  <Button small label="Make owner" busy={busy === `own-${m.user_id}`}
                    onPress={() => run(`own-${m.user_id}`, () => adminRpc('admin_set_group_owner', { p_group: g.id, p_user: m.user_id }), 'Owner changed.')} />
                  <Button small kind="danger" label="Remove" busy={busy === `rm-${m.user_id}`}
                    onPress={() => confirmThen('Remove from the group?', `${m.collection_name ?? m.email} leaves ${g.name}.`, 'Remove',
                      () => run(`rm-${m.user_id}`, () => adminRpc('admin_set_user_group', { p_user: m.user_id, p_group: null }), 'Removed.'))} />
                </View>
              ) : null}
            </View>
          );
        })}
        <View style={s.pad}>
          <Button small label={adding ? 'Done adding' : 'Add someone'} onPress={() => setAdding(!adding)} style={{ alignSelf: 'flex-start' }} />
          {adding ? (
            <>
              <Field value={q} onChangeText={setQ} placeholder="Search email or collection" autoCapitalize="none" />
              {candidates.map((u) => (
                <TouchableOpacity key={u.id} style={[styles.pick, webHover]} accessibilityRole="button" disabled={!!busy}
                  onPress={() => confirmThen(`Add to ${g.name}?`, u.group_name ? `${u.email} leaves ${u.group_name}.` : `${u.email} joins ${g.name}.`, 'Add',
                    () => run(`add-${u.id}`, () => adminRpc('admin_set_user_group', { p_user: u.id, p_group: g.id }), 'Added.'))}>
                  <Text style={type.body} numberOfLines={1}>{u.collection_name ?? u.email}</Text>
                  <Text style={type.caption} numberOfLines={1}>{u.email} · {u.group_name ?? 'no group'}</Text>
                </TouchableOpacity>
              ))}
            </>
          ) : null}
        </View>
      </Section>

      <Section title="Danger zone" footer="Members stay, with their records; they just aren’t in a group any more.">
        <Row label="Delete this group" icon="trash-outline" danger last
          onPress={() => confirmThen(`Delete ${g.name}?`, `${g.members.length} ${g.members.length === 1 ? 'person' : 'people'} will no longer be in a group.`, 'Delete',
            () => run('delete', () => adminRpc('admin_delete_group', { p_group: g.id }), 'Group deleted.'))} />
      </Section>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.inner}><UnlockedNote />{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, padding: 16, paddingBottom: 48 },
  inner: { ...column(760) },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  member: {
    flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  memberBtns: { flexDirection: 'row', gap: 6 },
  pick: { backgroundColor: colors.bg, borderRadius: radius.sm, padding: 12, gap: 2 },
});
