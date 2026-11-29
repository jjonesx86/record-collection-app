import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Href, router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AdminAction, adminAccountAction, adminRpc } from '../../src/services/supabase';
import { confirmThen } from '../../src/services/notify';
import { AdminGate, UnlockedNote, useAdmin } from '../../src/components/admin/AdminGate';
import { Badge, Button, Field, fmtDate, fmtDateTime, isBlocked, Message, Row, Section, s } from '../../src/components/admin/ui';
import type { AdminGroup, AdminUserDetail } from '../../src/components/admin/types';
import { Thumb } from '../../src/components/Thumb';
import { colors, column, radius, type, webHover, SAFE_BOTTOM } from '../../src/theme';

/** /admin/user?id=<user id>: everything about one account, and what an admin can change. */
export default function AdminUserScreen() {
  return (
    <AdminGate>
      <UserPage />
    </AdminGate>
  );
}

function UserPage() {
  const { id: rawId } = useLocalSearchParams<{ id?: string }>();
  const [id, setId] = useState<string | null>(null);
  const { handle } = useAdmin();
  const [d, setD] = useState<AdminUserDetail | null>(null);
  const [groups, setGroups] = useState<AdminGroup[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ error?: string | null; status?: string | null }>({});
  const [deleted, setDeleted] = useState(false);

  // Read the id after mount (static page, pre-rendered without the URL).
  useEffect(() => {
    const v = (typeof rawId === 'string' && rawId) || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('id') : null);
    setId(v);
  }, [rawId]);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [detail, gs] = await Promise.all([
        adminRpc<AdminUserDetail>('admin_user', { p_user: id }),
        adminRpc<AdminGroup[]>('admin_groups'),
      ]);
      setD(detail); setGroups(gs);
    } catch (e) { setMsg({ error: handle(e, 'Could not load this account.') }); }
  }, [id, handle]);
  useEffect(() => { load(); }, [load]);

  /** Run one change, show the result, reload. */
  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key); setMsg({});
    try { await fn(); setMsg({ status: done }); await load(); }
    catch (e) { setMsg({ error: handle(e, 'That didn’t work.') }); }
    finally { setBusy(null); }
  };
  const account = (key: AdminAction, done: string, email?: string) => run(key, () => adminAccountAction(key, id!, email), done);

  if (deleted) {
    return (
      <Shell>
        <Text style={[type.heading, { marginTop: 30, textAlign: 'center' }]}>Account deleted</Text>
        <Button label="Back to users" onPress={() => router.replace('/admin' as Href)} style={{ marginTop: 16 }} />
      </Shell>
    );
  }
  if (!d) return <Shell><Message {...msg} />{!msg.error ? <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} /> : null}</Shell>;
  const u = d.user;
  if (!u) return <Shell><Text style={[type.secondary, { marginTop: 30, textAlign: 'center' }]}>This account no longer exists.</Text></Shell>;
  const blocked = isBlocked(u.banned_until);

  return (
    <Shell>
      <View style={styles.head}>
        <Thumb uri={u.profile_image_url ?? null} size={56} style={styles.avatar} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={type.heading} numberOfLines={1}>{u.collection_name ?? '—'}</Text>
          <Text style={type.secondary} selectable numberOfLines={1}>{u.email}</Text>
          <View style={styles.badges}>
            {u.is_admin ? <Badge text="admin" tone="accent" /> : null}
            {u.email_confirmed_at ? <Badge text="email confirmed" tone="success" /> : <Badge text="email not confirmed" tone="gold" />}
            {blocked ? <Badge text="blocked" tone="danger" /> : null}
          </View>
        </View>
      </View>
      <Message {...msg} />

      <Section title="Account">
        <Row label="Joined" value={fmtDateTime(u.created_at)} />
        <Row label="Last sign-in" value={fmtDateTime(u.last_sign_in_at)} />
        <Row label="Albums / wish list" value={`${d.records.filter((r) => !r.is_wishlist).length} / ${d.records.filter((r) => r.is_wishlist).length}`} last />
      </Section>
      <View style={[s.buttons, { marginTop: 10 }]}>
        {!u.email_confirmed_at ? (
          <>
            <Button small label="Mark email confirmed" busy={busy === 'confirm_email'} onPress={() => account('confirm_email', 'Email marked as confirmed.')} />
            <Button small label="Resend confirmation email" busy={busy === 'resend_confirmation'} onPress={() => account('resend_confirmation', 'Confirmation email sent.')} />
          </>
        ) : null}
        <Button small label="Send password reset email" busy={busy === 'send_password_reset'}
          onPress={() => confirmThen('Send a password reset email?', `To ${u.email}.`, 'Send', () => account('send_password_reset', 'Password reset email sent.'))} />
        {!u.is_admin ? (
          blocked ? (
            <Button small label="Unblock" busy={busy === 'unblock'} onPress={() => account('unblock', 'Unblocked: they can sign in again.')} />
          ) : (
            <Button small kind="danger" label="Block sign-in" busy={busy === 'block'}
              onPress={() => confirmThen('Block this account?', 'They can’t sign in until you unblock them. Their records stay, and their group still sees them.', 'Block', () => account('block', 'Blocked.'))} />
          )
        ) : null}
      </View>
      <EditLine
        label="Change email" initial={u.email} placeholder="new@example.com" busy={busy === 'change_email'}
        onSave={(v) => confirmThen('Change their email?', `From ${u.email} to ${v}. They sign in with the new one; no confirmation email is sent.`, 'Change',
          () => account('change_email', 'Email changed.', v))}
      />

      <Section title="Collection profile">
        <EditLine inline label="Collection name" initial={u.collection_name ?? ''} busy={busy === 'name'}
          onSave={(v) => run('name', () => adminRpc('admin_set_collection_name', { p_user: u.id, p_name: v }), 'Collection name saved.')} />
        <EditLine inline label="Public link" initial={u.url_slug ?? ''} placeholder="off" busy={busy === 'slug'}
          onSave={(v) => run('slug', () => adminRpc('admin_set_public_link', { p_user: u.id, p_slug: v || null }), v ? 'Public link saved.' : 'Public link turned off.')}
          extra={u.url_slug ? (
            <>
              <Button small label="Open" onPress={() => Linking.openURL(`/c?u=${encodeURIComponent(u.url_slug!)}`)} />
              <Button small kind="danger" label="Turn off" busy={busy === 'slug-off'}
                onPress={() => run('slug-off', () => adminRpc('admin_set_public_link', { p_user: u.id, p_slug: null }), 'Public link turned off.')} />
            </>
          ) : null} />
      </Section>

      <GroupSection u={u} groups={groups} busy={busy} run={run} />

      <Albums records={d.records} busy={busy}
        onDelete={(r) => confirmThen('Delete this album?', `${r.artist} – ${r.album} from their ${r.is_wishlist ? 'wish list' : 'collection'}. This can’t be undone.`, 'Delete',
          () => run(`rec-${r.id}`, () => adminRpc('admin_delete_record', { p_record: r.id }), 'Album deleted.'))} />

      {d.log.length ? (
        <Section title="Admin history for this account">
          {d.log.map((l, i) => (
            <View key={i} style={[s.row, i === d.log.length - 1 && s.rowLast]}>
              <Text style={[type.secondary, { flex: 1, color: colors.text }]}>{l.action}</Text>
              <Text style={type.caption}>{fmtDateTime(l.at)}</Text>
            </View>
          ))}
        </Section>
      ) : null}

      {!u.is_admin ? <DeleteAccount email={u.email} busy={busy === 'delete_user'}
        onDelete={() => { setBusy('delete_user'); setMsg({});
          adminAccountAction('delete_user', u.id).then(() => setDeleted(true))
            .catch((e) => setMsg({ error: handle(e, 'Could not delete the account.') })).finally(() => setBusy(null)); }} /> : null}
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

/** A text box with Save (only when changed). `inline` = a row inside a Section. */
function EditLine({ label, initial, placeholder, onSave, busy, inline, extra }: {
  label: string; initial: string; placeholder?: string; onSave: (v: string) => void; busy?: boolean; inline?: boolean; extra?: React.ReactNode;
}) {
  const [v, setV] = useState(initial);
  useEffect(() => setV(initial), [initial]);
  const changed = v.trim() !== initial.trim();
  return (
    <View style={inline ? [s.pad, styles.lineBorder] : { marginTop: 12, gap: 6 }}>
      <Text style={type.caption}>{label}</Text>
      <View style={styles.line}>
        <Field value={v} onChangeText={setV} placeholder={placeholder} autoCapitalize="none" style={{ flex: 1 }} />
        <Button small kind="primary" label="Save" disabled={!changed} busy={busy} onPress={() => onSave(v.trim())} />
      </View>
      {extra ? <View style={s.buttons}>{extra}</View> : null}
    </View>
  );
}

function GroupSection({ u, groups, busy, run }: {
  u: NonNullable<AdminUserDetail['user']>; groups: AdminGroup[]; busy: string | null;
  run: (key: string, fn: () => Promise<unknown>, done: string) => Promise<void>;
}) {
  const [moving, setMoving] = useState(false);
  const [newName, setNewName] = useState('');
  const others = groups.filter((g) => g.id !== u.group_id);
  return (
    <Section title="Group" footer="Moving someone takes them out of their current group (if they owned it, the longest-standing member becomes owner; an empty group is deleted). Nobody’s records change.">
      {u.group_id ? (
        <Row label={u.group_name ?? 'Group'} value={u.group_owner ? 'owner' : 'member'} icon="people-outline"
          onPress={() => router.push({ pathname: '/admin/group', params: { id: u.group_id! } } as Href)} />
      ) : <Row label="Not in a group" icon="people-outline" />}
      <View style={s.pad}>
        <View style={s.buttons}>
          <Button small label={moving ? 'Cancel' : 'Move to another group'} onPress={() => setMoving(!moving)} />
          {u.group_id ? (
            <Button small kind="danger" label="Remove from group" busy={busy === 'ungroup'}
              onPress={() => confirmThen('Remove from group?', `Take them out of ${u.group_name}.`, 'Remove',
                () => run('ungroup', () => adminRpc('admin_set_user_group', { p_user: u.id, p_group: null }), 'Removed from the group.'))} />
          ) : null}
        </View>
        {moving ? (
          <>
            {others.map((g) => (
              <TouchableOpacity key={g.id} style={[styles.pick, webHover]} accessibilityRole="button" disabled={!!busy}
                onPress={() => confirmThen(`Move to ${g.name}?`, u.group_id ? `They leave ${u.group_name}.` : '', 'Move',
                  () => run('move', () => adminRpc('admin_set_user_group', { p_user: u.id, p_group: g.id }), `Moved to ${g.name}.`).then(() => setMoving(false)))}>
                <Text style={type.body}>{g.name}</Text>
                <Text style={type.caption}>{g.members.length} {g.members.length === 1 ? 'person' : 'people'}</Text>
              </TouchableOpacity>
            ))}
            <Text style={[type.caption, { marginTop: 6 }]}>Or create a new group with them as owner:</Text>
            <View style={styles.line}>
              <Field value={newName} onChangeText={setNewName} placeholder="New group name" style={{ flex: 1 }} />
              <Button small kind="primary" label="Create" disabled={!newName.trim()} busy={busy === 'create'}
                onPress={() => run('create', () => adminRpc('admin_create_group', { p_name: newName.trim(), p_owner: u.id }), `Created ${newName.trim()}.`)
                  .then(() => { setNewName(''); setMoving(false); })} />
            </View>
          </>
        ) : null}
      </View>
    </Section>
  );
}

function Albums({ records, busy, onDelete }: {
  records: AdminUserDetail['records']; busy: string | null; onDelete: (r: AdminUserDetail['records'][number]) => void;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return records.filter((r) => !t || `${r.artist} ${r.album}`.toLowerCase().includes(t));
  }, [records, q]);
  return (
    <Section title={`Albums (${records.length})`}>
      {!open ? (
        <Row label={records.length ? 'Show albums' : 'No albums'} onPress={records.length ? () => setOpen(true) : undefined} icon="disc-outline" last />
      ) : (
        <>
          <View style={s.pad}><Field value={q} onChangeText={setQ} placeholder="Search their albums" /></View>
          {shown.slice(0, 300).map((r) => (
            <View key={r.id} style={[s.row, { gap: 12 }]}>
              <Thumb uri={r.album_art_url} size={40} style={styles.cover} />
              <View style={{ flex: 1 }}>
                <Text style={type.body} numberOfLines={1}>{r.album}</Text>
                <Text style={type.caption} numberOfLines={1}>{r.artist}{r.year ? ` · ${r.year}` : ''} · added {fmtDate(r.created_at)}</Text>
              </View>
              {r.is_wishlist ? <Badge text="wish list" tone="gold" /> : null}
              <TouchableOpacity onPress={() => onDelete(r)} disabled={!!busy} accessibilityLabel={`Delete ${r.album}`} style={[styles.del, webHover]}>
                {busy === `rec-${r.id}` ? <ActivityIndicator size="small" color={colors.danger} /> : <Ionicons name="trash-outline" size={18} color={colors.danger} />}
              </TouchableOpacity>
            </View>
          ))}
          {shown.length > 300 ? <Text style={[type.caption, { padding: 14 }]}>Showing 300 of {shown.length}: search to narrow it down.</Text> : null}
        </>
      )}
    </Section>
  );
}

function DeleteAccount({ email, busy, onDelete }: { email: string; busy: boolean; onDelete: () => void }) {
  const [typed, setTyped] = useState('');
  return (
    <Section title="Danger zone" footer="Deletes the account, all their albums, wish list, photos and covers, and takes them out of their group. This can’t be undone.">
      <View style={s.pad}>
        <Text style={type.secondary}>Type DELETE to delete {email}:</Text>
        <View style={styles.line}>
          <Field value={typed} onChangeText={setTyped} placeholder="DELETE" autoCapitalize="characters" style={{ flex: 1 }} />
          <Button small kind="danger" label="Delete account" disabled={typed !== 'DELETE'} busy={busy} onPress={onDelete} />
        </View>
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, padding: 16, paddingBottom: 48 },
  inner: { ...column(760) },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 8 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.placeholder },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lineBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  pick: { backgroundColor: colors.bg, borderRadius: radius.sm, padding: 12, gap: 2 },
  cover: { width: 40, height: 40, borderRadius: 4, backgroundColor: colors.placeholder },
  del: { padding: 6 },
});
