import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TextInputProps, TouchableOpacity, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, type, webHover } from '../../theme';

/** Small building blocks shared by the admin pages (app/admin/*). */

export function Section({ title, children, footer }: { title: string; children: React.ReactNode; footer?: string }) {
  return (
    <View style={s.sectionWrap}>
      <Text style={s.sectionLabel}>{title}</Text>
      <View style={s.section}>{children}</View>
      {footer ? <Text style={s.footer}>{footer}</Text> : null}
    </View>
  );
}

export function Row({ label, value, onPress, icon, danger, last }: {
  label: string; value?: string | null; onPress?: () => void; icon?: React.ComponentProps<typeof Ionicons>['name'];
  danger?: boolean; last?: boolean;
}) {
  const body = (
    <View style={[s.row, last && s.rowLast]}>
      {icon ? <Ionicons name={icon} size={18} color={danger ? colors.danger : colors.accent} style={s.rowIcon} /> : null}
      <Text style={[s.rowLabel, danger && { color: colors.danger }]} numberOfLines={1}>{label}</Text>
      {value != null ? <Text style={s.rowValue} numberOfLines={2}>{value}</Text> : null}
      {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.textMuted} /> : null}
    </View>
  );
  return onPress ? (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button" style={webHover}>{body}</TouchableOpacity>
  ) : body;
}

export function Button({ label, onPress, kind = 'secondary', busy, disabled, small, style }: {
  label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; busy?: boolean; disabled?: boolean;
  small?: boolean; style?: ViewStyle;
}) {
  const bg = kind === 'primary' ? colors.accent : kind === 'danger' ? colors.dangerSoft : colors.cardRaised;
  const fg = kind === 'primary' ? colors.onAccent : kind === 'danger' ? colors.danger : colors.text;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      style={[s.btn, small && s.btnSmall, { backgroundColor: bg }, (disabled || busy) && { opacity: 0.5 }, webHover, style]}
    >
      {busy ? <ActivityIndicator color={fg} size="small" /> : <Text style={[s.btnText, small && s.btnTextSmall, { color: fg }]}>{label}</Text>}
    </TouchableOpacity>
  );
}

export function Field(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.textMuted} autoCorrect={false} {...props} style={[s.input, props.style]} />;
}

export function Stat({ label, value, tone }: { label: string; value: number | string; tone?: 'warn' }) {
  return (
    <View style={s.stat}>
      <Text style={[s.statValue, tone === 'warn' && { color: colors.gold }]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

export function Badge({ text, tone = 'muted' }: { text: string; tone?: 'muted' | 'accent' | 'gold' | 'danger' | 'success' }) {
  const fg = { muted: colors.textSecondary, accent: colors.accent, gold: colors.gold, danger: colors.danger, success: colors.success }[tone];
  const bg = { muted: colors.cardRaised, accent: colors.accentSoft, gold: colors.goldSoft, danger: colors.dangerSoft, success: 'rgba(52,199,89,0.14)' }[tone];
  return <Text style={[s.badge, { color: fg, backgroundColor: bg }]}>{text}</Text>;
}

export function Message({ error, status }: { error?: string | null; status?: string | null }) {
  if (error) return <Text style={s.error}>{error}</Text>;
  if (status) return <Text style={s.status}>{status}</Text>;
  return null;
}

export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
export const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
export const isBlocked = (until?: string | null) => !!until && new Date(until).getTime() > Date.now();

export const s = StyleSheet.create({
  sectionWrap: { marginTop: 22 },
  sectionLabel: { ...type.section, marginBottom: 8, marginLeft: 4 },
  section: { backgroundColor: colors.card, borderRadius: radius.md, overflow: 'hidden' },
  footer: { ...type.caption, marginTop: 6, marginHorizontal: 4, lineHeight: 17 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, minHeight: 48,
  },
  rowLast: { borderBottomWidth: 0 },
  rowIcon: { width: 20 },
  rowLabel: { ...type.body, flexShrink: 0 },
  rowValue: { ...type.secondary, flex: 1, textAlign: 'right' },
  pad: { padding: 14, gap: 10 },
  btn: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 16, minHeight: 44 },
  btnSmall: { paddingVertical: 6, paddingHorizontal: 12, minHeight: 32 },
  btnText: { fontSize: 15, fontWeight: '700' },
  btnTextSmall: { fontSize: 13 },
  input: {
    backgroundColor: colors.bg, color: colors.text, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 16,
  },
  stat: { backgroundColor: colors.card, borderRadius: radius.md, padding: 14, flexGrow: 1, flexBasis: 140, gap: 2 },
  statValue: { fontSize: 24, fontWeight: '800', color: colors.text },
  statLabel: { ...type.caption, color: colors.textSecondary },
  badge: { fontSize: 11, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
  error: { color: colors.danger, fontSize: 14, marginTop: 10 },
  status: { color: colors.success, fontSize: 14, marginTop: 10 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
