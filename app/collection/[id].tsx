import React, { useState, useEffect } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  useWindowDimensions,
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
import { HeroGlow } from '../../src/components/HeroGlow';
import { FlipCover } from '../../src/components/FlipCover';
import { colors, column, radius, space, type, webHover } from '../../src/theme';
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

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | 'delete' | 'move'>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Header: back chevron (web needs its own: no history after a refresh) and
  // a "⋯" menu with the occasional actions; while editing, Cancel / Save.
  useEffect(() => {
    navigation.setOptions({
      title: editing ? 'Edit Album' : '',
      gestureEnabled: !editing,
      headerBackVisible: Platform.OS !== 'web' ? !editing : false,
      headerLeft: editing
        ? () => (
            <TouchableOpacity onPress={() => setEditing(false)} style={styles.headerBtn} accessibilityRole="button">
              <Text style={styles.headerCancel}>Cancel</Text>
            </TouchableOpacity>
          )
        : Platform.OS !== 'web'
          ? undefined
          : () => (
              <TouchableOpacity onPress={goBack} style={styles.headerIconBtn} accessibilityRole="button" accessibilityLabel="Back">
                <Ionicons name="chevron-back" size={26} color={colors.text} />
              </TouchableOpacity>
            ),
      headerRight: editing
        ? () => (
            <TouchableOpacity onPress={() => handleSaveRef.current?.()} style={styles.headerBtn} accessibilityRole="button">
              <Text style={styles.headerSave}>Save</Text>
            </TouchableOpacity>
          )
        : () => (
            <TouchableOpacity onPress={() => setMenuOpen(true)} style={styles.headerIconBtn} accessibilityRole="button" accessibilityLabel="More actions">
              <Ionicons name="ellipsis-horizontal-circle-outline" size={26} color={colors.text} />
            </TouchableOpacity>
          ),
    });
  }, [editing, navigation]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveRef = React.useRef<(() => void) | null>(null);
  const { width: windowWidth } = useWindowDimensions();

  if (!record) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <Ionicons name="disc-outline" size={44} color={colors.textMuted} />
          <Text style={styles.notFound}>Album not found</Text>
          <TouchableOpacity onPress={goBack}><Text style={styles.link}>Back to your collection</Text></TouchableOpacity>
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
    setFormError(null);
    setEditing(true);
  };

  const handleSave = async () => {
    if (saving) return;
    if (!artist.trim() || !album.trim()) {
      setFormError('Artist and album are required.');
      return;
    }
    setSaving(true);
    setFormError(null);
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
      setFormError(e instanceof Error ? e.message : 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };
  handleSaveRef.current = handleSave;

  // Alert.alert does nothing on web, so confirmations are drawn in the page.
  const doDelete = async () => {
    setConfirm(null);
    setDeleting(true);
    try {
      await deleteRecord(record.id);
      removeRecord(record.id);
      goBack();
    } catch {
      setDeleting(false);
      setArtMessage({ text: 'Could not remove this album. Try again.', isError: true });
    }
  };

  const askMoveToCollection = () => {
    if (useCollectionStore.getState().hasDuplicate(record.artist, record.album, record.id)) {
      setArtMessage({ text: `"${record.album}" is already in your collection.`, isError: true });
      return;
    }
    setConfirm('move');
  };

  const doMoveToCollection = async () => {
    setConfirm(null);
    setMovingToCollection(true);
    try {
      await moveToCollection(record.id);
      updateStoreRecord(record.id, { is_wishlist: false });
      setArtMessage({ text: 'Moved to your collection. Enjoy!', isError: false });
    } catch (e) {
      setArtMessage({ text: e instanceof Error ? e.message : 'Could not move this album.', isError: true });
    } finally {
      setMovingToCollection(false);
    }
  };

  // Pick a photo (on phones the browser also offers "Take Photo") and use it as the cover.
  const handleOwnPhoto = async () => {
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
    setArtMessage(null);
    try {
      const artUrl = await findAlbumArt({ artist: record.artist, album: record.album });
      if (!artUrl) {
        setArtMessage({ text: 'No album art found on Discogs or MusicBrainz.', isError: true });
        return;
      }
      const saved = await saveCover(record.id, artUrl);
      if (saved) updateStoreRecord(record.id, { album_art_url: saved });
      setArtMessage({ text: 'Album art updated.', isError: false });
    } catch (e) {
      setArtMessage({ text: e instanceof Error ? e.message : 'Failed to fetch album art.', isError: true });
    } finally {
      setRefreshingArt(false);
    }
  };

  const where = record.is_wishlist ? 'Wish List' : 'Collection';
  const meta = [record.year, record.label, record.genre].filter(Boolean).join(' · ');
  const coverSize = Math.min(windowWidth - 64, 300);
  const busy = refreshingArt || uploadingPhoto;

  if (editing) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <KeyboardDismissWrapper>
            <ScrollView contentContainerStyle={styles.editContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
              <EditField label="Artist" required value={artist} onChangeText={setArtist} placeholder="e.g. The Beatles" />
              <EditField label="Album" required value={album} onChangeText={setAlbum} placeholder="e.g. Abbey Road" />
              <EditField label="Genre" value={genre} onChangeText={setGenre} placeholder="e.g. Rock" />
              <EditField label="Year" value={year} onChangeText={setYear} placeholder="e.g. 1969" keyboardType="number-pad" />
              <EditField label="Label" value={label} onChangeText={setLabel} placeholder="e.g. Apple Records" />
              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
              <TouchableOpacity style={[styles.primaryButton, saving && styles.disabled]} onPress={handleSave} disabled={saving} activeOpacity={0.85}>
                <Text style={styles.primaryButtonText}>{saving ? 'Saving…' : 'Save Changes'}</Text>
              </TouchableOpacity>
            </ScrollView>
          </KeyboardDismissWrapper>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const menuItems: MenuItem[] = [
    { icon: 'pencil-outline', label: 'Edit details', onPress: openEdit },
    { icon: 'refresh-outline', label: refreshingArt ? 'Fetching album art…' : 'Refresh album art', onPress: handleRefreshArt, disabled: busy },
    { icon: 'camera-outline', label: uploadingPhoto ? 'Uploading photo…' : 'Use my own photo as cover', onPress: handleOwnPhoto, disabled: busy },
    { icon: 'musical-notes-outline', label: record.tracklist?.length ? 'Refresh tracklist' : 'Find tracklist', onPress: handleRefreshTracks, disabled: loadingTracks },
    { icon: 'trash-outline', label: `Remove from ${where}`, onPress: () => setConfirm('delete'), danger: true },
  ];

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Hero: cover over a soft blurred copy of itself */}
        <View style={styles.hero}>
          <HeroGlow uri={record.album_art_url} />
          <View style={[styles.coverShadow, { width: coverSize, height: coverSize }]}>
            <FlipCover
              uri={record.album_art_url}
              size={coverSize}
              tracks={record.tracklist}
              loading={loadingTracks}
              onFind={handleRefreshTracks}
              message={trackMessage}
            />
          </View>
          {busy ? <Text style={styles.heroStatus}>{refreshingArt ? 'Fetching album art…' : 'Uploading photo…'}</Text> : null}
        </View>

        <View style={styles.body}>
          {record.is_wishlist ? (
            <View style={styles.wishBadge}>
              <Ionicons name="gift" size={13} color={colors.onGold} />
              <Text style={styles.wishBadgeText}>On your wish list</Text>
            </View>
          ) : null}
          <Text style={styles.album}>{record.album}</Text>
          <Text style={styles.artist}>{record.artist}</Text>
          {meta ? <Text style={styles.meta}>{meta}</Text> : (
            <TouchableOpacity onPress={openEdit}><Text style={styles.link}>Add year, label and genre</Text></TouchableOpacity>
          )}

          {artMessage ? (
            <Text style={[styles.message, artMessage.isError && styles.messageError]}>{artMessage.text}</Text>
          ) : null}

          {record.is_wishlist ? (
            <>
              <TouchableOpacity
                style={[styles.primaryButton, styles.goldButton, movingToCollection && styles.disabled]}
                onPress={askMoveToCollection}
                disabled={movingToCollection}
                activeOpacity={0.85}
              >
                <Ionicons name="checkmark-circle" size={19} color={colors.onGold} />
                <Text style={[styles.primaryButtonText, { color: colors.onGold }]}>
                  {movingToCollection ? 'Moving…' : 'I bought this!'}
                </Text>
              </TouchableOpacity>
              <BuyLinks record={record} theme="dark" />
            </>
          ) : null}

          <View style={styles.tracksCard}>
            <Text style={styles.sectionTitle}>Tracklist</Text>
            {loadingTracks ? (
              <Text style={styles.tracksEmpty}>Looking up tracklist…</Text>
            ) : record.tracklist && record.tracklist.length > 0 ? (
              <Tracklist tracks={record.tracklist} />
            ) : (
              <TouchableOpacity onPress={handleRefreshTracks}>
                <Text style={styles.tracksEmpty}>No tracklist yet. <Text style={styles.link}>Find tracklist</Text></Text>
              </TouchableOpacity>
            )}
            {trackMessage ? (
              <Text style={[styles.message, trackMessage.isError && styles.messageError, { marginTop: 8 }]}>{trackMessage.text}</Text>
            ) : null}
          </View>
        </View>
      </ScrollView>

      <ActionMenu visible={menuOpen} items={menuItems} onClose={() => setMenuOpen(false)} />

      {confirm ? (
        <ConfirmDialog
          title={confirm === 'delete' ? `Remove from ${where}?` : 'I bought this!'}
          message={confirm === 'delete'
            ? `"${record.album}" by ${record.artist} will be removed.`
            : `Move "${record.album}" to your collection?`}
          confirmLabel={confirm === 'delete' ? (deleting ? 'Removing…' : 'Remove') : 'Move to Collection'}
          danger={confirm === 'delete'}
          onCancel={() => setConfirm(null)}
          onConfirm={confirm === 'delete' ? doDelete : doMoveToCollection}
        />
      ) : null}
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
  label, required, value, onChangeText, placeholder, keyboardType,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'number-pad';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}{required ? ' *' : ''}</Text>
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
    <View>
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

type MenuItem = { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean; danger?: boolean };

/** Bottom sheet of occasional actions (opened from the header's ⋯). */
function ActionMenu({ visible, items, onClose }: { visible: boolean; items: MenuItem[]; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          {items.map((it, i) => (
            <TouchableOpacity
              key={it.label}
              style={[styles.menuRow, i > 0 && styles.menuRowBorder, it.disabled && styles.disabled]}
              disabled={it.disabled}
              onPress={() => { onClose(); it.onPress(); }}
              accessibilityRole="button"
            >
              <Ionicons name={it.icon} size={20} color={it.danger ? colors.danger : colors.accent} />
              <Text style={[styles.menuText, it.danger && { color: colors.danger }]}>{it.label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.menuCancel} onPress={onClose} accessibilityRole="button">
            <Text style={styles.menuCancelText}>Cancel</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ConfirmDialog({ title, message, confirmLabel, danger, onCancel, onConfirm }: {
  title: string; message: string; confirmLabel: string; danger?: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={[styles.backdrop, { justifyContent: 'center' }]} onPress={onCancel}>
        <Pressable style={styles.dialog} onPress={() => {}}>
          <Text style={styles.dialogTitle}>{title}</Text>
          <Text style={styles.dialogMsg}>{message}</Text>
          <View style={styles.dialogActions}>
            <TouchableOpacity style={styles.dialogBtn} onPress={onCancel}>
              <Text style={styles.dialogCancel}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.dialogBtn, styles.dialogConfirmBtn, danger && { backgroundColor: colors.danger }]} onPress={onConfirm}>
              <Text style={styles.dialogConfirm}>{confirmLabel}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  notFound: { fontSize: 18, color: colors.textSecondary },
  link: { color: colors.accent, fontWeight: '600' },
  scroll: { paddingBottom: 40 },

  headerBtn: { paddingHorizontal: 16, paddingVertical: 6 },
  headerIconBtn: { paddingHorizontal: 12, paddingVertical: 4 },
  headerCancel: { color: colors.textSecondary, fontSize: 16 },
  headerSave: { color: colors.accent, fontSize: 16, fontWeight: '700' },

  hero: { alignItems: 'center', paddingTop: 16, paddingBottom: 28, overflow: 'hidden' },
  coverShadow: {
    borderRadius: radius.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: 10,
  },
  cover: { borderRadius: radius.md },
  heroStatus: { marginTop: 10, color: colors.text, fontSize: 13 },

  body: { ...column(560), paddingHorizontal: space.lg, alignItems: 'center' },
  wishBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.gold,
    borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 12,
  },
  wishBadgeText: { color: colors.onGold, fontWeight: '700', fontSize: 12 },
  album: { fontSize: 26, fontWeight: '800', color: colors.text, textAlign: 'center' },
  artist: { fontSize: 18, color: colors.textSecondary, textAlign: 'center', marginTop: 4 },
  meta: { fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: 8 },
  message: { fontSize: 13, color: colors.success, textAlign: 'center', marginTop: 12 },
  messageError: { color: colors.danger },

  primaryButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    alignSelf: 'stretch', marginTop: 20, paddingVertical: 14, borderRadius: radius.md,
    backgroundColor: colors.accent, ...webHover,
  },
  goldButton: { backgroundColor: colors.gold },
  primaryButtonText: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.5 },

  tracksCard: {
    alignSelf: 'stretch', marginTop: 24, backgroundColor: colors.card,
    borderRadius: radius.lg, paddingHorizontal: space.lg, paddingTop: 14, paddingBottom: 10,
  },
  sectionTitle: { ...type.section, marginBottom: 6 },
  tracksEmpty: { color: colors.textMuted, fontSize: 14, paddingVertical: 8 },
  sideLabel: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginTop: 12, marginBottom: 2 },
  trackRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 8, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  trackPos: { width: 32, fontSize: 14, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  trackTitle: { flex: 1, fontSize: 15, color: colors.text },
  trackDuration: { fontSize: 14, color: colors.textMuted, fontVariant: ['tabular-nums'] },

  // Edit
  editContent: { ...column(560), padding: space.lg, gap: space.md, paddingBottom: 40 },
  field: { backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10 },
  fieldLabel: { ...type.section, fontSize: 11, marginBottom: 4 },
  fieldInput: { fontSize: 17, color: colors.text, paddingVertical: 6, minHeight: 36 },
  errorText: { color: colors.danger, fontSize: 14 },

  // Menu + dialogs
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end', alignItems: 'center', padding: space.md },
  sheet: { width: '100%', maxWidth: 480, backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden', marginBottom: space.sm },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 15, paddingHorizontal: 18, ...webHover },
  menuRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  menuText: { color: colors.text, fontSize: 16 },
  menuCancel: { paddingVertical: 15, alignItems: 'center', borderTopWidth: 6, borderTopColor: colors.bgDeep, ...webHover },
  menuCancelText: { color: colors.textSecondary, fontSize: 16, fontWeight: '600' },
  dialog: { width: '100%', maxWidth: 400, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.xl, gap: space.md },
  dialogTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  dialogMsg: { color: colors.textSecondary, fontSize: 15, lineHeight: 21 },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, marginTop: space.sm },
  dialogBtn: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: radius.sm, ...webHover },
  dialogConfirmBtn: { backgroundColor: colors.accent },
  dialogCancel: { color: colors.textSecondary, fontSize: 16 },
  dialogConfirm: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
