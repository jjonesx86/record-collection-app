import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

type Destination = 'collection' | 'wishlist';

import { colors, column, radius, webHover } from '../../../src/theme';

const COLLECTION_COLOR = colors.accent;
const WISHLIST_COLOR = colors.gold;

export default function AddChoiceScreen() {
  const [destination, setDestination] = useState<Destination>('collection');

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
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
              size={30}
              color={destination === 'wishlist' ? WISHLIST_COLOR : COLLECTION_COLOR}
            />
          </View>
          <Text style={styles.optionTitle}>Scan Barcode</Text>
          <Text style={styles.optionSub}>Point at the UPC/EAN barcode on the sleeve</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.option}
          onPress={() => router.push({ pathname: '/add/manual', params: { destination } })}
          activeOpacity={0.8}
        >
          <View style={[styles.iconCircle, destination === 'wishlist' && styles.iconCircleWish]}>
            <Ionicons
              name="search-outline"
              size={30}
              color={destination === 'wishlist' ? WISHLIST_COLOR : COLLECTION_COLOR}
            />
          </View>
          <Text style={styles.optionTitle}>Search Manually</Text>
          <Text style={styles.optionSub}>Type artist and album to search Discogs</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { ...column(520), flex: 1, padding: 24, gap: 16, justifyContent: 'center', alignItems: 'center' },
  heading: { fontSize: 28, fontWeight: '800', color: colors.text, marginBottom: 2 },
  sub: { fontSize: 16, color: colors.textSecondary, marginBottom: 6 },
  toggle: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.pill, padding: 4, gap: 4, marginBottom: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 18, borderRadius: radius.pill, ...webHover },
  pillActiveCollection: { backgroundColor: colors.accent },
  pillActiveWishlist: { backgroundColor: colors.gold },
  pillText: { fontSize: 14, fontWeight: '700', color: colors.textMuted },
  pillTextOnAccent: { color: colors.onAccent },
  pillTextOnGold: { color: colors.onGold },
  option: {
    width: '100%', backgroundColor: colors.card, borderRadius: radius.lg, padding: 24,
    alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, ...webHover,
  },
  iconCircle: {
    width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.accentSoft, marginBottom: 4,
  },
  iconCircleWish: { backgroundColor: colors.goldSoft },
  optionTitle: { fontSize: 19, fontWeight: '700', color: colors.text },
  optionSub: { fontSize: 14, color: colors.textSecondary, textAlign: 'center' },
});
