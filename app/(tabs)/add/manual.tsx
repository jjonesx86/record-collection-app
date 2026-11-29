import React, { useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  ActivityIndicator,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AlbumArtImage } from '../../../src/components/AlbumArtImage';
import { colors, column, SAFE_NONE } from '../../../src/theme';
import { confirmThen, notify } from '../../../src/services/notify';
import { DiscogsResultsPicker } from '../../../src/components/DiscogsResultsPicker';
import { useDiscogs } from '../../../src/hooks/useDiscogs';
import { useCollectionStore } from '../../../src/store/collectionStore';
import { insertRecord, saveCover } from '../../../src/services/supabase';
import { findAlbumArt } from '../../../src/services/albumLookup';
import { DiscogsResult, VinylRecord } from '../../../src/types';

type Params = {
  destination?: 'collection' | 'wishlist';
  barcode?: string;
  prefillArtist?: string;
  prefillAlbum?: string;
  prefillYear?: string;
  prefillLabel?: string;
  prefillArt?: string;
  prefillDiscogsId?: string;
  discogsResults?: string;
};

const WISHLIST_COLOR = colors.gold;
const COLLECTION_COLOR = colors.accent;

export default function ManualEntryScreen() {
  const params = useLocalSearchParams<Params>();
  const destination = params.destination ?? 'collection';
  const isWishlist = destination === 'wishlist';

  const [artist, setArtist] = useState(params.prefillArtist ?? '');
  const [album, setAlbum] = useState(params.prefillAlbum ?? '');
  const [genre, setGenre] = useState('');
  const [year, setYear] = useState(params.prefillYear ?? '');
  const [label, setLabel] = useState(params.prefillLabel ?? '');
  const [artUrl, setArtUrl] = useState(params.prefillArt ?? '');
  const [discogsId, setDiscogsId] = useState(params.prefillDiscogsId ?? '');
  const [musicbrainzId, setMusicbrainzId] = useState('');
  const [pickerVisible, setPickerVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedRecord, setSavedRecord] = useState<VinylRecord | null>(null);

  const { results, isSearching, searchError, search, clearResults } = useDiscogs();

  const [preloadedResults] = useState<DiscogsResult[]>(() => {
    if (params.discogsResults) {
      try { return JSON.parse(params.discogsResults); } catch { return []; }
    }
    // Web fallback: results stored in sessionStorage to avoid URL length limits
    if (typeof sessionStorage !== 'undefined') {
      try {
        const stored = sessionStorage.getItem('pendingScanResults');
        if (stored) {
          sessionStorage.removeItem('pendingScanResults');
          return JSON.parse(stored);
        }
      } catch { /* ignore */ }
    }
    return [];
  });

  const displayResults = results.length > 0 ? results : preloadedResults;

  const addRecord = useCollectionStore((s) => s.addRecord);
  const updateStoreRecord = useCollectionStore((s) => s.updateRecord);
  const hasDuplicate = useCollectionStore((s) => s.hasDuplicate);
  const hasWishlistDuplicate = useCollectionStore((s) => s.hasWishlistDuplicate);

  const checkDuplicate = isWishlist ? hasWishlistDuplicate : hasDuplicate;
  const destLabel = isWishlist ? 'Wish List' : 'Collection';

  const handleSearch = () => {
    if (!artist.trim() && !album.trim()) {
      notify('Enter Details', 'Please enter at least an artist or album name.');
      return;
    }
    clearResults();
    search(artist, album);
    setPickerVisible(true);
  };

  const applyResult = (result: DiscogsResult) => {
    setArtist(result.artist);
    setAlbum(result.title);
    setYear(result.year ? String(result.year) : '');
    setLabel(result.label ?? '');
    setArtUrl(result.cover_image ?? result.thumb ?? '');
    setDiscogsId(result.discogs_id);
    setMusicbrainzId(result.musicbrainz_id ?? '');
    setPickerVisible(false);
  };

  const handleSelectResult = (result: DiscogsResult) => {
    if (result.artist && result.title && checkDuplicate(result.artist, result.title)) {
      setPickerVisible(false);
      confirmThen(
        `Already in ${destLabel}`,
        `"${result.title}" by ${result.artist} is already in your ${destLabel.toLowerCase()}.`,
        'Add Anyway',
        () => applyResult(result),
      );
      return;
    }
    applyResult(result);
  };

  const handleSave = async () => {
    if (!artist.trim() || !album.trim()) {
      notify('Missing Info', 'Artist and album are required.');
      return;
    }

    if (checkDuplicate(artist, album)) {
      confirmThen(
        'Duplicate Found',
        `"${album}" by ${artist} is already in your ${destLabel.toLowerCase()}. Save anyway?`,
        'Save Anyway',
        () => doSave(),
      );
      return;
    }

    doSave();
  };

  const doSave = async () => {
    setSaving(true);
    try {
      const newRecord = await insertRecord({
        artist: artist.trim(),
        album: album.trim(),
        genre: genre.trim() || undefined,
        year: year ? parseInt(year, 10) : undefined,
        label: label.trim() || undefined,
        album_art_url: artUrl.trim() || undefined,
        discogs_id: discogsId || undefined,
        musicbrainz_id: musicbrainzId || undefined,
        is_wishlist: isWishlist,
      });
      addRecord(newRecord);
      setSavedRecord(newRecord);

      // In the background: find art if Discogs gave none, then copy it into our storage.
      const applyArt = (url: string | null) => {
        if (!url) return;
        updateStoreRecord(newRecord.id, { album_art_url: url });
        setSavedRecord(prev => prev ? { ...prev, album_art_url: url } : prev);
      };
      const source = artUrl.trim();
      (source ? Promise.resolve(source) : findAlbumArt({ artist: artist.trim(), album: album.trim() }))
        .then(url => (url ? saveCover(newRecord.id, url) : null))
        .then(applyArt)
        .catch(() => {});
    } catch (e) {
      notify('Error', e instanceof Error ? e.message : 'Failed to save record.');
    } finally {
      setSaving(false);
    }
  };

  const accentColor = isWishlist ? WISHLIST_COLOR : COLLECTION_COLOR;

  if (savedRecord) {
    return (
      <SafeAreaView style={styles.container} edges={SAFE_NONE}>
        <View style={styles.successContainer}>
          <AlbumArtImage uri={savedRecord.album_art_url} size={140} style={styles.successArt} />
          <Ionicons name="checkmark-circle" size={48} color={colors.success} style={styles.successIcon} />
          <Text style={styles.successTitle}>{savedRecord.album}</Text>
          <Text style={styles.successArtist}>{savedRecord.artist}</Text>
          <Text style={styles.successDest}>
            Added to your {isWishlist ? 'wish list' : 'collection'}
          </Text>
          <View style={styles.successActions}>
            <TouchableOpacity
              style={[styles.successBtn, { backgroundColor: accentColor }]}
              onPress={() => router.push(`/collection/${savedRecord.id}` as any)}
              activeOpacity={0.8}
            >
              <Text style={styles.successBtnText}>View Album</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.successBtnSecondary}
              onPress={() => router.replace('/(tabs)/add' as any)}
              activeOpacity={0.8}
            >
              <Text style={styles.successBtnSecondaryText}>Add Another</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={SAFE_NONE}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <KeyboardDismissWrapper>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          {artUrl ? (
            <View style={styles.artPreview}>
              <AlbumArtImage uri={artUrl} size={120} style={styles.art} />
            </View>
          ) : null}

          {/* Destination badge */}
          <View style={[styles.destBadge, { borderColor: accentColor }]}>
            <Ionicons
              name={isWishlist ? 'gift-outline' : 'disc-outline'}
              size={14}
              color={accentColor}
            />
            <Text style={[styles.destBadgeText, { color: accentColor }]}>
              Adding to: {destLabel}
            </Text>
          </View>

          <Field label="Artist *" value={artist} onChangeText={setArtist} placeholder="e.g. The Beatles" />
          <Field label="Album *" value={album} onChangeText={setAlbum} placeholder="e.g. Abbey Road" />
          <Field label="Genre" value={genre} onChangeText={setGenre} placeholder="e.g. Rock" />
          <Field label="Year" value={year} onChangeText={setYear} placeholder="e.g. 1969" keyboardType="number-pad" />
          <Field label="Label" value={label} onChangeText={setLabel} placeholder="e.g. Apple Records" />

          <TouchableOpacity
            style={[styles.searchBtn, { borderColor: accentColor }]}
            onPress={handleSearch}
            activeOpacity={0.8}
          >
            <Text style={[styles.searchBtnText, { color: accentColor }]}>Search Discogs</Text>
          </TouchableOpacity>

          {params.barcode ? (
            <Text style={styles.barcodeNote}>Barcode: {params.barcode}</Text>
          ) : null}

          <TouchableOpacity
            style={[styles.saveBtn, { backgroundColor: accentColor }, saving && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={saving}
            activeOpacity={0.8}
          >
            {saving ? (
              <ActivityIndicator color={colors.onAccent} />
            ) : (
              <Text style={styles.saveBtnText}>
                {isWishlist ? 'Add to Wish List' : 'Add to Collection'}
              </Text>
            )}
          </TouchableOpacity>
        </ScrollView>
        </KeyboardDismissWrapper>
      </KeyboardAvoidingView>

      <DiscogsResultsPicker
        visible={pickerVisible}
        results={displayResults}
        isLoading={isSearching}
        error={searchError}
        onSelect={handleSelectResult}
        onClose={() => setPickerVisible(false)}
      />
    </SafeAreaView>
  );
}

function KeyboardDismissWrapper({ children }: { children: React.ReactElement }) {
  if (Platform.OS === 'web') return children;
  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      {children}
    </TouchableWithoutFeedback>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'number-pad';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.fieldInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        keyboardType={keyboardType ?? 'default'}
        autoCapitalize="words"
        autoCorrect={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flex: {
    flex: 1,
  },
  content: {
    ...column(560),
    padding: 16,
    gap: 12,
    paddingBottom: 40,
  },
  artPreview: {
    alignItems: 'center',
    marginBottom: 8,
  },
  art: {
    borderRadius: 8,
  },
  destBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    borderWidth: 1.5,
    borderRadius: 20,
    paddingVertical: 5,
    paddingHorizontal: 12,
  },
  destBadgeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  field: {
    backgroundColor: colors.card,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  fieldInput: {
    fontSize: 17,
    color: colors.text,
    paddingVertical: 6,
    minHeight: 36,
  },
  searchBtn: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  searchBtnText: {
    fontSize: 16,
    fontWeight: '600',
  },
  barcodeNote: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
  },
  saveBtn: {
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    color: colors.onAccent,
    fontSize: 17,
    fontWeight: '700',
  },

  // Success screen
  successContainer: {
    ...column(480),
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 8,
  },
  successArt: {
    borderRadius: 12,
    marginBottom: 8,
  },
  successIcon: {
    marginTop: 4,
  },
  successTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    marginTop: 4,
  },
  successArtist: {
    fontSize: 16,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  successDest: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    marginBottom: 8,
  },
  successActions: {
    width: '100%',
    gap: 10,
    marginTop: 8,
  },
  successBtn: {
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  successBtnText: {
    color: colors.onAccent,
    fontSize: 16,
    fontWeight: '600',
  },
  successBtnSecondary: {
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    backgroundColor: colors.card,
  },
  successBtnSecondaryText: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
});
