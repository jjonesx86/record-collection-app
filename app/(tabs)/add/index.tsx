import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';

type Destination = 'collection' | 'wishlist';

import { colors, column, radius, type, webHover, SAFE_NONE } from '../../../src/theme';

const COLLECTION_COLOR = colors.accent;
const WISHLIST_COLOR = colors.gold;

export default function AddChoiceScreen() {
  const [destination, setDestination] = useState<Destination>('collection');

  return (
    <SafeAreaView style={styles.container} edges={SAFE_NONE}>
      {/* Scrolls on short screens (a phone browser's toolbars leave ~650 px);
          centred when it fits. */}
      <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.content}>
        <Text style={styles.heading}>Add an Album</Text>
        <Text style={styles.sub}>Where would you like to add it?</Text>

        {/* Destination toggle */}
        <View style={styles.toggle}>
          <TouchableOpacity
            style={[styles.pill, destination === 'collection' && styles.pillActiveCollection]}
            onPress={() => setDestination('collection')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="disc-outline"
              size={16}
              color={destination === 'collection' ? colors.onAccent : colors.textMuted}
            />
            <Text style={[styles.pillText, destination === 'collection' && styles.pillTextOnAccent]}>
              My Collection
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.pill, destination === 'wishlist' && styles.pillActiveWishlist]}
            onPress={() => setDestination('wishlist')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="gift-outline"
              size={16}
              color={destination === 'wishlist' ? colors.onGold : colors.textMuted}
            />
            <Text style={[styles.pillText, destination === 'wishlist' && styles.pillTextOnGold]}>
              Wish List
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.option}
          onPress={() => router.push({ pathname: '/add/scan', params: { destination } })}
          activeOpacity={0.8}
        >
          <View style={[styles.iconCircle, destination === 'wishlist' && styles.iconCircleWish]}>
            <Ionicons
              name="barcode-outline"
              size={26}
              color={destination === 'wishlist' ? WISHLIST_COLOR : COLLECTION_COLOR}
            />
          </View>
          <Text style={styles.optionTitle}>Scan Barcode</Text>
          <Text style={styles.optionSub}>See if you or the family already have it, then add it</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.option}
          onPress={() => router.push({ pathname: '/add/manual', params: { destination } })}
          activeOpacity={0.8}
        >
          <View style={[styles.iconCircle, destination === 'wishlist' && styles.iconCircleWish]}>
            <Ionicons
              name="search-outline"
              size={26}
              color={destination === 'wishlist' ? WISHLIST_COLOR : COLLECTION_COLOR}
            />
          </View>
          <Text style={styles.optionTitle}>Search Manually</Text>
          <Text style={styles.optionSub}>Type artist and album to search Discogs</Text>
        </TouchableOpacity>

        {/* Store mode: scanning shows what a record means for you; the list
            gathers everyone's wish lists for a trip to the record store. */}
        <TouchableOpacity
          style={styles.storeRow}
          onPress={() => router.push('/shopping')}
          activeOpacity={0.8}
          accessibilityRole="button"
        >
          <Ionicons name="storefront-outline" size={22} color={colors.gold} />
          <View style={styles.storeText}>
            <Text style={styles.storeTitle}>Going record shopping?</Text>
            <Text style={styles.storeSub}>Everyone's wish lists, sorted like the bins</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, justifyContent: 'center' },
  content: { ...column(520), paddingHorizontal: 20, paddingVertical: 20, gap: 14, alignItems: 'center' },
  heading: { ...type.title, marginBottom: 2 },
  sub: { fontSize: 16, color: colors.textSecondary, marginBottom: 6 },
  toggle: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.pill, padding: 4, gap: 4, marginBottom: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 18, borderRadius: radius.pill, ...webHover },
  pillActiveCollection: { backgroundColor: colors.accent },
  pillActiveWishlist: { backgroundColor: colors.gold },
  pillText: { fontSize: 14, fontWeight: '700', color: colors.textMuted },
  pillTextOnAccent: { color: colors.onAccent },
  pillTextOnGold: { color: colors.onGold },
  option: {
    width: '100%', backgroundColor: colors.card, borderRadius: radius.lg, paddingVertical: 18, paddingHorizontal: 20,
    alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.border, ...webHover,
  },
  iconCircle: {
    width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.accentSoft, marginBottom: 2,
  },
  iconCircleWish: { backgroundColor: colors.goldSoft },
  optionTitle: { ...type.heading },
  optionSub: { fontSize: 14, color: colors.textSecondary, textAlign: 'center' },
  storeRow: {
    width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.goldSoft,
    borderRadius: radius.lg, paddingVertical: 14, paddingHorizontal: 16, ...webHover,
  },
  storeText: { flex: 1, gap: 2 },
  storeTitle: { ...type.cardTitle },
  storeSub: { fontSize: 14, color: colors.textSecondary },
});
