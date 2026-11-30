import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Href, router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { adminRpc } from '../src/services/supabase';
import { AdminGate, UnlockedNote, useAdmin } from '../src/components/admin/AdminGate';
import { Badge, Button, Field, fmtDate, fmtDateTime, isBlocked, Message, Section, Stat, s } from '../src/components/admin/ui';
import type { AdminGroup, AdminJobs, AdminLogEntry, AdminOverview, AdminUser } from '../src/components/admin/types';
import { colors, column, radius, type, webHover, SAFE_BOTTOM } from '../src/theme';

/**
 * Admin tools (Settings → Admin; site owner only, behind the authenticator
 * code — see AdminGate). Overview, Users, Groups, background Jobs and the
 * admin Log. A user or group opens /admin/user?id= or /admin/group?id=.
 */
const TABS = ['Overview', 'Users', 'Groups', 'Jobs', 'Log'] as const;
type Tab = (typeof TABS)[number];

export default function AdminScreen() {
  return (
    <AdminGate>
      <AdminHome />
    </AdminGate>
  );
}

function AdminHome() {
  const [tab, setTab] = useState<Tab>('Overview');
  const [userFilter, setUserFilter] = useState<UserFilter>('All');
  return (
    <SafeAreaView style={styles.container} edges={SAFE_BOTTOM}>
      <View style={styles.tabs}>
        {TABS.map((t) => (
          <TouchableOpacity key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabOn, webHover]} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
            <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {tab === 'Overview' ? <Overview openUsers={(f) => { setUserFilter(f); setTab('Users'); }} />
        : tab === 'Users' ? <Users filter={userFilter} setFilter={setUserFilter} />
        : tab === 'Groups' ? <Groups />
        : tab === 'Jobs' ? <Jobs />
        : <Log />}
    </SafeAreaView>
  );
}

/** Loads with `load`, shows a spinner / error, pull to refresh. */
function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const { handle } = useAdmin();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const run = useCallback(async () => {
    setRefreshing(true);
    try { setData(await load()); setError(null); } catch (e) { setError(handle(e, 'Could not load.')); }
    finally { setRefreshing(false); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, [run]);
  return { data, error, refreshing, reload: run };
}

function Page({ children, refreshing, onRefresh }: { children: React.ReactNode; refreshing: boolean; onRefresh: () => void }) {
  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
    >
      <View style={styles.inner}>
        <UnlockedNote />
        {children}
      </View>
    </ScrollView>
  );
}

// ── Overview ───────────────────────────────────────────────────────────────
function Overview({ openUsers }: { openUsers: (f: UserFilter) => void }) {
  const { data, error, refreshing, reload } = useLoad(() => adminRpc<AdminOverview>('admin_overview'));
  const max = Math.max(1, ...(data?.signups_by_week ?? []).map((w) => w.n));
  return (
    <Page refreshing={refreshing} onRefresh={reload}>
      <Message error={error} />
      {!data ? <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} /> : (
        <>
          {data.alerts?.length ? (
            <View style={styles.alertsBox}>
              <Text style={[s.sectionLabel, { color: colors.gold, marginTop: 0 }]}>NEEDS A LOOK</Text>
              {data.alerts.map((a, i) => (
                <TouchableOpacity
                  key={i}
                  onPress={() => {
                    if (a.kind === 'signups' || !a.id) openUsers('All');
                    else router.push({ pathname: a.kind === 'group' ? '/admin/group' : '/admin/user', params: { id: a.id } } as Href);
                  }}
                  style={styles.alertRow}
                  accessibilityRole="button"
                >
                  <Ionicons name="warning-outline" size={16} color={colors.gold} />
                  <Text style={[styles.alertText, { flex: 1 }]}>{a.text}</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.gold} />
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          <Text style={s.sectionLabel}>PEOPLE</Text>
          <View style={styles.stats}>
            <Stat label="Accounts" value={data.users} />
            <Stat label="New this week" value={data.signups_7d} />
            <Stat label="New in 30 days" value={data.signups_30d} />
            <Stat label="Signed in this week" value={data.active_7d} />
          </View>
          <View style={[styles.stats, { marginTop: 8 }]}>
            <Stat label="Email not confirmed" value={data.unconfirmed} tone={data.unconfirmed_old ? 'warn' : undefined} />
            <Stat label="Blocked" value={data.blocked} />
            <Stat label="Not in a group" value={data.no_group} />
            <Stat label="Groups" value={data.groups} />
          </View>
          {data.unconfirmed_old ? (
            <TouchableOpacity onPress={() => openUsers('Unconfirmed')} style={styles.alert} accessibilityRole="button">
              <Text style={styles.alertText}>
                {data.unconfirmed_old} account{data.unconfirmed_old === 1 ? '' : 's'} never confirmed their email (over 2 days old).
                Possibly spam: review →
              </Text>
            </TouchableOpacity>
          ) : null}

          <Text style={[s.sectionLabel, { marginTop: 22 }]}>RECORDS</Text>
          <View style={styles.stats}>
            <Stat label="Albums in collections" value={data.albums} />
            <Stat label="On wish lists" value={data.wishlist} />
            <Stat label="Public links on" value={data.public_links} />
          </View>

          <Section title="Sign-ups per week">
            <View style={styles.chart}>
              {data.signups_by_week.map((w) => (
                <View key={w.week} style={styles.barCol}>
                  <Text style={styles.barN}>{w.n || ''}</Text>
                  <View style={[styles.bar, { height: 4 + (w.n / max) * 80 }]} />
                  <Text style={styles.barLabel}>{new Date(w.week + 'T00:00:00').toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })}</Text>
                </View>
              ))}
            </View>
          </Section>
        </>
      )}
    </Page>
  );
}

// ── Users ──────────────────────────────────────────────────────────────────
const USER_FILTERS = ['All', 'Unconfirmed', 'Blocked', 'No group', 'Public link'] as const;
type UserFilter = (typeof USER_FILTERS)[number];

function Users({ filter, setFilter }: { filter: UserFilter; setFilter: (f: UserFilter) => void }) {
  const [q, setQ] = useState('');
  const { data, error, refreshing, reload } = useLoad(() => adminRpc<AdminUser[]>('admin_users', { p_search: null }));
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data ?? []).filter((u) =>
      (!t || [u.email, u.collection_name, u.group_name].some((x) => x?.toLowerCase().includes(t))) &&
      (filter === 'All' || (filter === 'Unconfirmed' && !u.email_confirmed_at) || (filter === 'Blocked' && isBlocked(u.banned_until)) ||
        (filter === 'No group' && !u.group_id) || (filter === 'Public link' && !!u.url_slug)));
  }, [data, q, filter]);
  return (
    <Page refreshing={refreshing} onRefresh={reload}>
      <Field value={q} onChangeText={setQ} placeholder="Search email, collection or group" autoCapitalize="none" style={{ marginTop: 8 }} />
      <View style={styles.chips}>
        {USER_FILTERS.map((f) => (
          <TouchableOpacity key={f} onPress={() => setFilter(f)} style={[styles.chip, filter === f && styles.chipOn, webHover]} accessibilityRole="button">
            <Text style={[styles.chipText, filter === f && styles.chipTextOn]}>{f}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Message error={error} />
      {!data ? <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} /> : (
        <>
          <Text style={styles.count}>{shown.length} of {data.length} accounts</Text>
          <View style={s.section}>
            {shown.map((u, i) => (
              <TouchableOpacity key={u.id} onPress={() => router.push({ pathname: '/admin/user', params: { id: u.id } } as Href)}
                style={[styles.item, i === shown.length - 1 && { borderBottomWidth: 0 }, webHover]} accessibilityRole="button">
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.itemTitle} numberOfLines={1}>{u.email}</Text>
                  <Text style={styles.itemSub} numberOfLines={1}>
                    {u.collection_name ?? '—'} · {u.group_name ?? 'no group'}{u.group_owner ? ' (owner)' : ''}
                  </Text>
                  <View style={styles.badges}>
                    <Text style={styles.itemMeta}>{u.albums} albums · {u.wishlist} wished · joined {fmtDate(u.created_at)}</Text>
                    {u.is_admin ? <Badge text="admin" tone="accent" /> : null}
                    {!u.email_confirmed_at ? <Badge text="unconfirmed" tone="gold" /> : null}
                    {isBlocked(u.banned_until) ? <Badge text="blocked" tone="danger" /> : null}
                    {u.url_slug ? <Badge text="public link" /> : null}
                  </View>
                </View>
              </TouchableOpacity>
            ))}
            {shown.length === 0 ? <Text style={[styles.itemSub, { padding: 14 }]}>No accounts match.</Text> : null}
          </View>
        </>
      )}
    </Page>
  );
}

// ── Groups ─────────────────────────────────────────────────────────────────
function Groups() {
  const { data, error, refreshing, reload } = useLoad(() => adminRpc<AdminGroup[]>('admin_groups'));
  return (
    <Page refreshing={refreshing} onRefresh={reload}>
      <Message error={error} />
      {!data ? <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} /> : (
        <>
          <Text style={styles.count}>{data.length} groups · create one for someone from their user page</Text>
          <View style={s.section}>
            {data.map((g, i) => {
              const owner = g.members.find((m) => m.user_id === g.owner_id);
              return (
                <TouchableOpacity key={g.id} onPress={() => router.push({ pathname: '/admin/group', params: { id: g.id } } as Href)}
                  style={[styles.item, i === data.length - 1 && { borderBottomWidth: 0 }, webHover]} accessibilityRole="button">
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.itemTitle} numberOfLines={1}>{g.name}</Text>
                    <Text style={styles.itemSub} numberOfLines={1}>
                      {g.members.length} {g.members.length === 1 ? 'person' : 'people'} · owner {owner?.collection_name ?? owner?.email ?? '—'}
                    </Text>
                    <Text style={styles.itemMeta}>created {fmtDate(g.created_at)} · invite code {g.invite_code}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}
    </Page>
  );
}

// ── Jobs ───────────────────────────────────────────────────────────────────
function Jobs() {
  const { handle } = useAdmin();
  const { data, error, refreshing, reload } = useLoad(() => adminRpc<AdminJobs>('admin_jobs'));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string | null; status?: string | null }>({});
  const retry = async () => {
    setBusy(true); setMsg({});
    try {
      const r = await adminRpc<{ covers: number; thumbs: number; details: number; tracklists: number }>('admin_retry_jobs');
      setMsg({ status: `Queued again: ${r.covers} covers, ${r.thumbs} thumbnails, ${r.details} album details, ${r.tracklists} tracklists.` });
      reload();
    } catch (e) { setMsg({ error: handle(e, 'Could not retry.') }); }
    finally { setBusy(false); }
  };
  const e = data?.enrichment ?? {};
  return (
    <Page refreshing={refreshing} onRefresh={reload}>
      <Message error={error} />
      {!data ? <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} /> : (
        <>
          <Section title="Waiting / gave up">
            <RowLine label="Covers still on outside sites" value={data.covers_pending} />
            <RowLine label="Covers that failed 3 times" value={data.cover_failures} warn />
            <RowLine label="Tracklists to look up" value={data.tracklists_pending} />
            <RowLine label="Tracklists given up (3 tries)" value={data.tracklists_given_up} warn />
            <RowLine label="Thumbnails to make" value={data.thumbs_todo} />
            <RowLine label="Thumbnails that failed" value={data.thumb_failures} warn />
            <RowLine label="Album details: filled / suggested / no match / errors"
              value={`${e.filled ?? 0} / ${e.suggested ?? 0} / ${e.no_match ?? 0} / ${e.error ?? 0}`} last />
          </Section>
          <View style={{ marginTop: 12 }}>
            <Button label="Retry everything that gave up" onPress={retry} busy={busy} />
            <Message {...msg} />
          </View>
          <Section title="Scheduled jobs (last run)">
            {data.runs.map((r, i) => (
              <View key={r.job} style={[styles.item, i === data.runs.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.badges}>
                    <Text style={styles.itemTitle}>{r.job}</Text>
                    <Badge text={!r.active ? 'paused' : r.last_status ?? 'not run yet'} tone={r.last_status === 'failed' ? 'danger' : r.last_status === 'succeeded' ? 'success' : 'muted'} />
                    {r.failed_24h ? <Badge text={`${r.failed_24h} failed in 24 h`} tone="danger" /> : null}
                  </View>
                  <Text style={styles.itemMeta}>{r.schedule} · {fmtDateTime(r.last_start)}{r.last_message ? ` · ${r.last_message}` : ''}</Text>
                </View>
              </View>
            ))}
          </Section>
        </>
      )}
    </Page>
  );
}

function RowLine({ label, value, warn, last }: { label: string; value: number | string; warn?: boolean; last?: boolean }) {
  return (
    <View style={[s.row, last && s.rowLast]}>
      <Text style={[type.secondary, { flex: 1, color: colors.text }]}>{label}</Text>
      <Text style={[type.cardTitle, warn && Number(value) > 0 && { color: colors.gold }]}>{value}</Text>
    </View>
  );
}

// ── Log ────────────────────────────────────────────────────────────────────
function Log() {
  const { data, error, refreshing, reload } = useLoad(() => adminRpc<AdminLogEntry[]>('admin_log_list', { p_limit: 300 }));
  return (
    <Page refreshing={refreshing} onRefresh={reload}>
      <Message error={error} />
      {!data ? <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} /> : data.length === 0 ? (
        <Text style={[styles.itemSub, { marginTop: 20, textAlign: 'center' }]}>Nothing yet. Every change made here is listed.</Text>
      ) : (
        <View style={[s.section, { marginTop: 12 }]}>
          {data.map((l, i) => (
            <TouchableOpacity key={l.id} disabled={!l.target_user && !l.target_group}
              onPress={() => router.push((l.target_user ? { pathname: '/admin/user', params: { id: l.target_user } } : { pathname: '/admin/group', params: { id: l.target_group! } }) as Href)}
              style={[styles.item, i === data.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.itemTitle}>{l.action}</Text>
                <Text style={styles.itemSub} numberOfLines={2}>
                  {[l.target_email ?? (l.details?.email as string | undefined), l.group_name, describe(l.details)].filter(Boolean).join(' · ')}
                </Text>
                <Text style={styles.itemMeta}>{fmtDateTime(l.at)}{l.admin_email ? ` · by ${l.admin_email}` : ''}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </Page>
  );
}

/** "from X to Y", album names etc. from a log entry's details. */
function describe(d: Record<string, unknown> | null): string {
  if (!d) return '';
  if ('from' in d || 'to' in d) return `${d.from ?? '—'} → ${d.to ?? '—'}`;
  if (d.artist) return `${d.artist} – ${d.album}`;
  if (d.name) return String(d.name);
  if ('covers' in d) return `covers ${d.covers}, thumbnails ${d.thumbs}, details ${d.details}, tracklists ${d.tracklists}`;
  return '';
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  tabs: {
    ...column(900), flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, flexWrap: 'wrap',
  },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.card },
  tabOn: { backgroundColor: colors.accent },
  tabText: { color: colors.textSecondary, fontSize: 14, fontWeight: '700' },
  tabTextOn: { color: colors.onAccent },
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 40 },
  inner: { ...column(900) },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  alert: { marginTop: 10, backgroundColor: colors.goldSoft, borderRadius: radius.md, padding: 12 },
  alertsBox: { backgroundColor: colors.goldSoft, borderRadius: radius.md, padding: 12, marginBottom: 12, gap: 4 },
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  alertText: { color: colors.gold, fontSize: 14, fontWeight: '600' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', padding: 14, height: 140 },
  barCol: { alignItems: 'center', flex: 1, gap: 4 },
  bar: { width: '60%', backgroundColor: colors.accent, borderRadius: 4 },
  barN: { ...type.caption, color: colors.text },
  barLabel: { ...type.caption, fontSize: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.card },
  chipOn: { backgroundColor: colors.accentSoft },
  chipText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: colors.accent },
  count: { ...type.caption, marginTop: 14, marginBottom: 8, marginLeft: 4 },
  item: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  itemTitle: { ...type.cardTitle, fontSize: 15 },
  itemSub: { ...type.secondary },
  itemMeta: { ...type.caption },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
});
