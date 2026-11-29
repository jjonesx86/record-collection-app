import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { claimGift, GiftClaim as Claim, unclaimGift } from '../services/supabase';
import { errorMessage } from '../services/notify';
import { colors, radius, type, webHover } from '../theme';

/**
 * "I'm getting this" for an album on someone else's wish list (people in
 * your group only). Everyone else in the group sees it's taken; the person
 * who wants it never does. Shown in the collection page's album sheet.
 */
export function GiftClaimBox({ recordId, ownerName, claim, myId, onChanged }: {
  recordId: string;
  ownerName: string;
  claim: Claim | undefined;
  myId: string;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); onChanged(); } catch (e) { setError(errorMessage(e, 'That didn’t work. Try again.')); onChanged(); }
    finally { setBusy(false); }
  };

  const mine = claim?.claimer_id === myId;
  // Same shape as "I bought this!" on your own album page: one full-width
  // button, a short line of plain text under it.
  return (
    <View style={styles.wrap}>
      {mine ? (
        <>
          <View style={[styles.btn, styles.btnMine]}>
            <Ionicons name="checkmark-circle" size={19} color={colors.gold} />
            <Text style={[styles.btnText, { color: colors.gold }]}>You’re getting this</Text>
          </View>
          <Text style={styles.sub}>
            Your group sees it’s taken. {ownerName} doesn’t.{' '}
            <Text style={styles.link} onPress={busy ? undefined : () => run(() => unclaimGift(recordId))} accessibilityRole="button">
              {busy ? 'Saving…' : 'Not getting it after all'}
            </Text>
          </Text>
        </>
      ) : claim ? (
        <View style={[styles.btn, styles.btnTaken]}>
          <Ionicons name="gift" size={18} color={colors.textSecondary} />
          <Text style={[styles.btnText, { color: colors.textSecondary }]}>{claim.claimer_name} is getting this</Text>
        </View>
      ) : (
        <>
          <TouchableOpacity style={[styles.btn, styles.btnGold, busy && { opacity: 0.6 }]} onPress={() => run(() => claimGift(recordId))} disabled={busy} accessibilityRole="button" activeOpacity={0.85}>
            {busy ? <ActivityIndicator color={colors.onGold} /> : (
              <>
                <Ionicons name="gift" size={19} color={colors.onGold} />
                <Text style={[styles.btnText, { color: colors.onGold }]}>I’m getting this</Text>
              </>
            )}
          </TouchableOpacity>
          <Text style={styles.sub}>Your group will see it’s taken, so nobody buys it twice. {ownerName} won’t.</Text>
        </>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', marginTop: 20, gap: 10 },
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14, paddingHorizontal: 16, borderRadius: radius.md, minHeight: 50,
  },
  btnGold: { backgroundColor: colors.gold, ...webHover },
  btnMine: { borderWidth: 1.5, borderColor: colors.gold },
  btnTaken: { backgroundColor: colors.card },
  btnText: { fontSize: 16, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  sub: { ...type.caption, color: colors.textSecondary, lineHeight: 18, textAlign: 'center' },
  link: { color: colors.accent, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 13, textAlign: 'center' },
});
