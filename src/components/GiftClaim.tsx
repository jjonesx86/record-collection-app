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
  return (
    <View style={styles.box}>
      {mine ? (
        <>
          <View style={styles.line}>
            <Ionicons name="gift" size={18} color={colors.gold} />
            <Text style={styles.title}>You’re getting this for {ownerName}</Text>
          </View>
          <Text style={styles.sub}>Others in your group see it’s taken. {ownerName} doesn’t.</Text>
          <TouchableOpacity onPress={() => run(() => unclaimGift(recordId))} disabled={busy} accessibilityRole="button" style={webHover}>
            <Text style={styles.link}>{busy ? 'Saving…' : 'Not getting it after all'}</Text>
          </TouchableOpacity>
        </>
      ) : claim ? (
        <View style={styles.line}>
          <Ionicons name="gift-outline" size={18} color={colors.textSecondary} />
          <Text style={styles.taken}>{claim.claimer_name} is getting this</Text>
        </View>
      ) : (
        <>
          <TouchableOpacity style={styles.btn} onPress={() => run(() => claimGift(recordId))} disabled={busy} accessibilityRole="button">
            {busy ? <ActivityIndicator color={colors.onGold} /> : (
              <>
                <Ionicons name="gift" size={18} color={colors.onGold} />
                <Text style={styles.btnText}>I’m getting this</Text>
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
  box: { alignSelf: 'stretch', backgroundColor: colors.goldSoft, borderRadius: radius.md, padding: 14, gap: 8, marginTop: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { ...type.cardTitle, color: colors.gold, flexShrink: 1 },
  taken: { ...type.body, color: colors.textSecondary, flexShrink: 1 },
  sub: { ...type.caption, color: colors.textSecondary, lineHeight: 17 },
  link: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.gold,
    borderRadius: radius.pill, paddingVertical: 11, minHeight: 44, ...webHover,
  },
  btnText: { color: colors.onGold, fontSize: 15, fontWeight: '800' },
  error: { color: colors.danger, fontSize: 13 },
});
