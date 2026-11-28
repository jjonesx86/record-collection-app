import React, { useState, useEffect } from 'react';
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
} from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useCollectionStore } from '../../src/store/collectionStore';
import * as ImagePicker from 'expo-image-picker';
import { deleteRecord, moveToCollection, updateRecord, saveCover, uploadAlbumCoverPhoto } from '../../src/services/supabase';
import { findAlbumArt, findTracklist } from '../../src/services/albumLookup';
import { AlbumArtImage } from '../../src/components/AlbumArtImage';
import { BuyLinks } from '../../src/components/BuyLinks';
import { Track } from '../../src/types';

// Records whose tracklist lookup already ran this session (avoid repeat lookups).
const tracklistAttempted = new Set<string>();

export default function RecordDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const record = useCollectionStore((s) => s.records.find((r) => r.id === id));
  const removeRecord = useCollectionStore((s) => s.removeRecord);
  const updateStoreRecord = useCollectionStore((s) => s.updateRecord);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [refreshingArt, setRefreshingArt] = useState(false);
  const [movingToCollection, setMovingToCollection] = useState(false);
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [trackMessage, setTrackMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [artMessage, setArtMessage] = useState<{ text: string; isError: boolean } | null>(null);

  // Edit form state — initialised from record when edit mode opens
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [genre, setGenre] = useState('');
  const [year, setYear] = useState('');
  const [label, setLabel] = useState('');

  const navigation = useNavigation();

  // Fetch the tracklist once, then keep it on the record. [] = looked, none found.
  // (The background job also fills these in, and the database clears a saved
  // tracklist when the artist, title or Discogs link changes.)
  useEffect(() => {
    if (!record || record.tracklist != null || tracklistAttempted.has(record.id)) return;
    tracklistAttempted.add(record.id);
    let cancelled = false;
    setLoadingTracks(true);
    findTracklist(record)
      .then(async ({ tracklist, musicbrainz_id }) => {
        const updates: { tracklist: Track[]; musicbrainz_id?: string } = { tracklist: tracklist ?? [] };
        if (musicbrainz_id && !record.musicbrainz_id) updates.musicbrainz_id = musicbrainz_id;
        updateStoreRecord(record.id, updates);
        await updateRecord(record.id, updates).catch(() => {});
      })
      .catch(() => { /* leave unset; try again next session */ })
      .finally(() => { if (!cancelled) setLoadingTracks(false); });
    return () => { cancelled = true; };
  }, [record?.id, record?.tracklist == null]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Refresh Tracklist": look it up again now. Without a Discogs link, match
  // MusicBrainz afresh (a saved MusicBrainz id may be the wrong album).
  const handleRefreshTracks = async () => {
    if (!record || loadingTracks) return;
    setLoadingTracks(true);
    setTrackMessage(null);
    try {
      const { tracklist, musicbrainz_id } = await findTracklist({
        ...record,
        musicbrainz_id: record.discogs_id ? record.musicbrainz_id : undefined,
      });
      if (!tracklist?.length) {
        setTrackMessage({ text: 'No tracklist found on Discogs or MusicBrainz.', isError: true });
        if (record.tracklist == null) {
          updateStoreRecord(record.id, { tracklist: [] });
          await updateRecord(record.id, { tracklist: [] }).catch(() => {});
        }
        return;
      }
      const updates: { tracklist: Track[]; musicbrainz_id?: string } = { tracklist };
      if (musicbrainz_id) updates.musicbrainz_id = musicbrainz_id;
      await updateRecord(record.id, updates);
      updateStoreRecord(record.id, updates);
      setTrackMessage({ text: 'Tracklist updated.', isError: false });
    } catch {
      setTrackMessage({ text: "Couldn't reach Discogs or MusicBrainz. Try again in a minute.", isError: true });
    } finally {
      setLoadingTracks(false);
    }
  };

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/home');
    }
  };

  // On web: always render a custom back button with /home fallback (no navigation history after refresh).
  // On native: restore the system back button — native always has proper navigation history.
  useEffect(() => {
    navigation.setOptions({
      gestureEnabled: !editing,
      headerBackVisible: Platform.OS !== 'web' ? !editing : false,
      headerLeft: Platform.OS !== 'web' || editing ? undefined : () => (
        <TouchableOpacity onPress={goBack} style={{ flexDirection: 'row', alignItems: 'center', marginLeft: -8 }}>
          <Ionicons name="chevron-back" size={28} color="#fff" />
          <Text style={{ color: '#fff', fontSize: 17, marginLeft: -4 }}>Collection</Text>
        </TouchableOpacity>
      ),
    });
  }, [editing, navigation]);

  if (!record) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <Text style={styles.notFound}>Record not found</Text>
        </View>
      </SafeAreaView>
    );
  }

  const openEdit = () => {
    setArtist(record.artist);
    setAlbum(record.album);
    setGenre(record.genre ?? '');
    setYear(record.year ? String(record.year) : '');
    setLabel(record.label ?? '');
    setEditing(true);
  };

  const cancelEdit = () => setEditing(false);

  const handleSave = async () => {
    if (!artist.trim() || !album.trim()) {
      Alert.alert('Missing Info', 'Artist and album are required.');
      return;
    }
    setSaving(true);
    try {
      const updates = {
        artist: artist.trim(),
        album: album.trim(),
        genre: genre.trim() || undefined,
        year: year ? parseInt(year, 10) : undefined,
        label: label.trim() || undefined,
      };
      // The database clears the saved tracklist if the artist or title changed;
      // take the saved row so the page looks it up again.
      const saved = await updateRecord(record.id, updates);
      if (saved.tracklist == null) tracklistAttempted.delete(record.id);
      updateStoreRecord(record.id, { ...updates, tracklist: saved.tracklist, musicbrainz_id: saved.musicbrainz_id ?? undefined });
      setTrackMessage(null);
      setEditing(false);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (Platform.OS !== 'web') {
      const dest = record.is_wishlist ? 'wish list' : 'collection';
      Alert.alert(
        'Delete Record',
        `Remove "${record.album}" by ${record.artist} from your ${dest}?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              setDeleting(true);
              try {
                await deleteRecord(record.id);
                removeRecord(record.id);
                router.back();
              } catch (e) {
                Alert.alert('Error', 'Failed to delete record. Try again.');
                setDeleting(false);
              }
            },
          },
        ]
      );
    } else {
      setConfirmDelete(true);
    }
  };

  const doDelete = async () => {
    setConfirmDelete(false);
    setDeleting(true);
    try {
      await deleteRecord(record.id);
      removeRecord(record.id);
      router.back();
    } catch {
      setDeleting(false);
    }
  };

  const handleMoveToCollection = () => {
    const hasDuplicate = useCollectionStore.getState().hasDuplicate;
    if (hasDuplicate(record.artist, record.album, record.id)) {
      Alert.alert(
        'Already in Collection',
        `"${record.album}" by ${record.artist} is already in your collection.`,
        [{ text: 'OK' }]
      );
      return;
    }
    Alert.alert(
      'I bought this!',
      `Move "${record.album}" to your collection?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Move',
          onPress: async () => {
            setMovingToCollection(true);
            try {
              await moveToCollection(record.id);
              updateStoreRecord(record.id, { is_wishlist: false });
              router.back();
            } catch (e) {
              Alert.alert('Error', e instanceof Error ? e.message : 'Failed to move record.');
              setMovingToCollection(false);
            }
          },
        },
      ]
    );
  };

  // Pick a photo (on phones the browser also offers "Take Photo") and use it as the cover.
  const handleOwnPhoto = async () => {
    if (!record) return;
    setArtMessage(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      setUploadingPhoto(true);
      const url = await uploadAlbumCoverPhoto(record.id, result.assets[0].uri);
      updateStoreRecord(record.id, { album_art_url: url });
      setArtMessage({ text: 'Cover updated with your photo.', isError: false });
    } catch (e) {
      setArtMessage({ text: e instanceof Error ? e.message : 'Could not use that photo.', isError: true });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRefreshArt = async () => {
    setRefreshingArt(true);
    try {
      const artUrl = await findAlbumArt({ artist: record.artist, album: record.album });
      if (!artUrl) {
        Alert.alert('Not Found', 'No album art found on Discogs or MusicBrainz for this record.');
        return;
      }
      const saved = await saveCover(record.id, artUrl);
      if (saved) updateStoreRecord(record.id, { album_art_url: saved });
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to fetch album art.');
    } finally {
      setRefreshingArt(false);
    }
  };

  if (editing) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <KeyboardDismissWrapper>
          <ScrollView contentContainerStyle={styles.editContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
            <View style={styles.editHeader}>
              <TouchableOpacity onPress={cancelEdit} style={styles.editHeaderBtn}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <Text style={styles.editTitle}>Edit Record</Text>
              <TouchableOpacity
                onPress={handleSave}
                style={[styles.editHeaderBtn, saving && styles.disabled]}
                disabled={saving}
              >
                <Text style={styles.saveText}>{saving ? 'Saving…' : 'Save'}</Text>
              </TouchableOpacity>
            </View>

            <EditField label="Artist *" value={artist} onChangeText={setArtist} placeholder="e.g. The Beatles" />
            <EditField label="Album *" value={album} onChangeText={setAlbum} placeholder="e.g. Abbey Road" />
            <EditField label="Genre" value={genre} onChangeText={setGenre} placeholder="e.g. Rock" />
            <EditField label="Year" value={year} onChangeText={setYear} placeholder="e.g. 1969" keyboardType="number-pad" />
            <EditField label="Label" value={label} onChangeText={setLabel} placeholder="e.g. Apple Records" />
          </ScrollView>
          </KeyboardDismissWrapper>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.artContainer}>
          <AlbumArtImage uri={record.album_art_url} size={240} style={styles.art} />
        </View>

        <View style={styles.artButtons}>
          <TouchableOpacity
            style={[styles.artRefreshBtn, (refreshingArt || uploadingPhoto) && styles.disabled]}
            onPress={handleRefreshArt}
            disabled={refreshingArt || uploadingPhoto}
            activeOpacity={0.7}
          >
            <Ionicons name="refresh-outline" size={15} color="#007AFF" />
            <Text style={styles.artRefreshText}>
              {refreshingArt ? 'Fetching…' : 'Refresh Album Art'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.artRefreshBtn, (refreshingArt || uploadingPhoto) && styles.disabled]}
            onPress={handleOwnPhoto}
            disabled={refreshingArt || uploadingPhoto}
            activeOpacity={0.7}
            accessibilityLabel="Use my own photo as the cover"
          >
            <Ionicons name="camera-outline" size={15} color="#007AFF" />
            <Text style={styles.artRefreshText}>
              {uploadingPhoto ? 'Uploading…' : 'Use My Own Photo'}
            </Text>
          </TouchableOpacity>
        </View>
        {artMessage ? (
          <Text style={[styles.artMessage, artMessage.isError && styles.artMessageError]}>{artMessage.text}</Text>
        ) : null}

        <View style={styles.info}>
          <Text style={styles.album}>{record.album}</Text>
          <Text style={styles.artist}>{record.artist}</Text>

          <View style={styles.metaGrid}>
            {record.genre ? <MetaRow label="Genre" value={record.genre} /> : null}
            {record.year ? <MetaRow label="Year" value={String(record.year)} /> : null}
            {record.label ? <MetaRow label="Label" value={record.label} /> : null}
          </View>
        </View>

        {record.is_wishlist && (
          <TouchableOpacity
            style={[styles.buyButton, movingToCollection && styles.disabled]}
            onPress={handleMoveToCollection}
            disabled={movingToCollection}
            activeOpacity={0.8}
          >
            <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
            <Text style={styles.buyButtonText}>
              {movingToCollection ? 'Moving…' : 'I bought this!'}
            </Text>
          </TouchableOpacity>
        )}
        {record.is_wishlist ? (
          <View style={styles.buyLinks}>
            <BuyLinks record={record} theme="light" />
          </View>
        ) : null}

        <TouchableOpacity style={styles.editButton} onPress={openEdit} activeOpacity={0.8}>
          <Ionicons name="pencil-outline" size={18} color="#007AFF" />
          <Text style={styles.editButtonText}>Edit Details</Text>
        </TouchableOpacity>

        {loadingTracks ? (
          <Text style={styles.tracksLoading}>Looking up tracklist…</Text>
        ) : record.tracklist && record.tracklist.length > 0 ? (
          <Tracklist tracks={record.tracklist} />
        ) : null}
        <TouchableOpacity
          style={[styles.artRefreshBtn, styles.trackRefreshBtn, loadingTracks && styles.disabled]}
          onPress={handleRefreshTracks}
          disabled={loadingTracks}
          activeOpacity={0.7}
        >
          <Ionicons name="musical-notes-outline" size={15} color="#007AFF" />
          <Text style={styles.artRefreshText}>
            {record.tracklist?.length ? 'Refresh Tracklist' : 'Find Tracklist'}
          </Text>
        </TouchableOpacity>
        {trackMessage ? (
          <Text style={[styles.artMessage, trackMessage.isError && styles.artMessageError]}>{trackMessage.text}</Text>
        ) : null}

        <TouchableOpacity
          style={[styles.deleteButton, deleting && styles.disabled]}
          onPress={handleDelete}
          disabled={deleting}
        >
          <Ionicons name="trash-outline" size={18} color="#FF3B30" />
          <Text style={styles.deleteText}>
            {deleting ? 'Deleting…' : `Remove from ${record.is_wishlist ? 'Wish List' : 'Collection'}`}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {confirmDelete && (
        <View style={styles.confirmOverlay}>
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>Remove from {record.is_wishlist ? 'Wish List' : 'Collection'}?</Text>
            <Text style={styles.confirmMsg}>"{record.album}" by {record.artist} will be removed.</Text>
            <View style={styles.confirmActions}>
              <TouchableOpacity style={styles.confirmCancel} onPress={() => setConfirmDelete(false)}>
                <Text style={styles.confirmCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.confirmDelete} onPress={doDelete}>
                <Text style={styles.confirmDeleteText}>Remove</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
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

function EditField({
  label, value, onChangeText, placeholder, keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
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
        placeholderTextColor="#AAA"
        keyboardType={keyboardType ?? 'default'}
        autoCapitalize="words"
        autoCorrect={false}
      />
    </View>
  );
}

/** Groups vinyl positions ("A1", "B2") under "Side A" / "Side B" headings. */
function Tracklist({ tracks }: { tracks: Track[] }) {
  const sides: { side: string | null; tracks: Track[] }[] = [];
  for (const t of tracks) {
    const side = /^[A-Z]\d+$/i.test(t.position) ? t.position[0].toUpperCase() : null;
    const last = sides[sides.length - 1];
    if (last && last.side === side) last.tracks.push(t);
    else sides.push({ side, tracks: [t] });
  }
  const showSides = sides.some((s) => s.side);
  return (
    <View style={styles.tracksCard}>
      <Text style={styles.tracksTitle}>Tracklist</Text>
      {sides.map((group, gi) => (
        <View key={`${group.side}-${gi}`}>
          {showSides && group.side ? <Text style={styles.sideLabel}>Side {group.side}</Text> : null}
          {group.tracks.map((t, i) => (
            <View key={`${t.position}-${i}`} style={styles.trackRow}>
              <Text style={styles.trackPos}>{t.position}</Text>
              <Text style={styles.trackTitle} numberOfLines={2}>{t.title}</Text>
              {t.duration ? <Text style={styles.trackDuration}>{t.duration}</Text> : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metaRow}>
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={styles.metaValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  flex: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  notFound: { fontSize: 18, color: '#888' },
  content: { padding: 20, alignItems: 'center', gap: 16 },

  artContainer: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 6,
    borderRadius: 8,
  },
  art: { borderRadius: 8 },

  artRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#F0F7FF',
  },
  artRefreshText: { fontSize: 13, color: '#007AFF' },
  artButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  buyLinks: { alignSelf: 'stretch', marginTop: -2, marginBottom: 16 },
  trackRefreshBtn: { alignSelf: 'center', marginTop: 12, marginBottom: 8 },
  artMessage: { fontSize: 13, color: '#34C759', textAlign: 'center' },
  artMessageError: { color: '#FF3B30' },

  info: { width: '100%', gap: 6, alignItems: 'center' },
  album: { fontSize: 24, fontWeight: '700', color: '#111', textAlign: 'center' },
  artist: { fontSize: 18, color: '#444', textAlign: 'center' },

  metaGrid: { marginTop: 12, width: '100%', gap: 8 },
  tracksLoading: { marginTop: 4, fontSize: 14, color: '#888', textAlign: 'center' },
  tracksCard: { alignSelf: 'stretch', marginTop: 4, backgroundColor: '#fff', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14 },
  tracksTitle: { fontSize: 13, fontWeight: '700', color: '#6D6D72', textTransform: 'uppercase', letterSpacing: 0.5, paddingVertical: 8 },
  sideLabel: { fontSize: 12, fontWeight: '600', color: '#8E8E93', marginTop: 10, marginBottom: 2 },
  trackRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 7, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E5EA' },
  trackPos: { width: 32, fontSize: 14, color: '#8E8E93', fontVariant: ['tabular-nums'] },
  trackTitle: { flex: 1, fontSize: 15, color: '#111' },
  trackDuration: { fontSize: 14, color: '#8E8E93', fontVariant: ['tabular-nums'] },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
  },
  metaLabel: { fontSize: 14, color: '#888', fontWeight: '500' },
  metaValue: { fontSize: 14, color: '#111', fontWeight: '500', textAlign: 'right', flex: 1, paddingLeft: 12 },

  buyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: '#34C759',
    width: '100%',
    justifyContent: 'center',
  },
  buyButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },

  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#007AFF',
    width: '100%',
    justifyContent: 'center',
  },
  editButtonText: { color: '#007AFF', fontSize: 16, fontWeight: '500' },

  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#FF3B30',
    width: '100%',
    justifyContent: 'center',
  },
  deleteText: { color: '#FF3B30', fontSize: 16, fontWeight: '500' },
  disabled: { opacity: 0.5 },

  // Edit mode
  editContent: { padding: 16, gap: 12, paddingBottom: 40 },
  editHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
  },
  editHeaderBtn: { padding: 4 },
  editTitle: { fontSize: 17, fontWeight: '600', color: '#111' },
  cancelText: { fontSize: 16, color: '#888' },
  saveText: { fontSize: 16, color: '#007AFF', fontWeight: '600' },
  field: {
    backgroundColor: '#F2F2F7',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#888',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  fieldInput: { fontSize: 17, color: '#111', paddingVertical: 6, minHeight: 36 },
  confirmOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 32,
  },
  confirmBox: {
    backgroundColor: '#fff', borderRadius: 16, padding: 24, width: '100%', maxWidth: 400, gap: 12,
  },
  confirmTitle: { fontSize: 17, fontWeight: '700', color: '#111' },
  confirmMsg: { fontSize: 15, color: '#444' },
  confirmActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 4 },
  confirmCancel: { paddingVertical: 10, paddingHorizontal: 16 },
  confirmCancelText: { color: '#007AFF', fontSize: 16 },
  confirmDelete: { paddingVertical: 10, paddingHorizontal: 16 },
  confirmDeleteText: { color: '#FF3B30', fontSize: 16, fontWeight: '600' },
});
