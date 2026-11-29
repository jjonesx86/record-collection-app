import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { readAsText } from '../../src/services/fileSystem';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { parseCsv, ImportPreview } from '../../src/services/csvImport';
import {
  upsertRecords,
  fetchAllRecords,
  signOut,
  updateUserProfile,
  uploadProfileImage,
  getCurrentUser,
  updateEmail,
  updatePassword,
  deleteAllUserRecords,
  deleteMyAccount,
  signOutLocal,
  fetchMyShareSlug,
  fetchUserProfile,
  updateShareSlug,
  slugify,
  shareUrl,
  saveCover,
  isUsableCoverUrl,
  fetchEnrichmentSummary,
  EnrichmentSummary,
} from '../../src/services/supabase';
import { findAlbumArt } from '../../src/services/albumLookup';
import { useCollectionStore } from '../../src/store/collectionStore';
import { notify, errorMessage } from '../../src/services/notify';
import { buildCollectionCsv, exportFileName } from '../../src/services/csvExport';
import { downloadTextFile } from '../../src/services/download';
import { colors, column, radius, type, webHover, SAFE_NONE } from '../../src/theme';
import { Thumb } from '../../src/components/Thumb';
import { fetchAdminStatus, fetchMyGroup } from '../../src/services/supabase';

type ImportState = 'idle' | 'preview' | 'importing' | 'done';
type ArtState = 'idle' | 'running' | 'done';


export default function SettingsScreen() {
  const [importState, setImportState] = useState<ImportState>('idle');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importedCount, setImportedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [artState, setArtState] = useState<ArtState>('idle');
  const [artProgress, setArtProgress] = useState({ done: 0, total: 0, found: 0 });

  const records = useCollectionStore((s) => s.records);
  const setRecords = useCollectionStore((s) => s.setRecords);
  const setLastFetched = useCollectionStore((s) => s.setLastFetched);
  const updateStoreRecord = useCollectionStore((s) => s.updateRecord);
  const collectionName = useCollectionStore((s) => s.collectionName);
  const setCollectionName = useCollectionStore((s) => s.setCollectionName);
  const profileImageUri = useCollectionStore((s) => s.profileImageUri);
  const setProfileImageUri = useCollectionStore((s) => s.setProfileImageUri);

  // The name box is filled from the database, not just the remembered value:
  // that could be stale or the default "My Record Collection" (the page is
  // pre-rendered without it, and opening Settings directly didn't load the
  // profile). Save stays disabled until the real name has loaded, so it can't
  // overwrite the name with the default.
  const [nameInput, setNameInput] = useState('');
  const [nameLoaded, setNameLoaded] = useState(false);
  const nameEdited = useRef(false);
  const [emailInput, setEmailInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  useEffect(() => {
    getCurrentUser()
      .then((user) => { if (user?.email) setEmailInput(user.email); })
      .catch(() => {});
    fetchUserProfile()
      .then((profile) => {
        if (!profile) return;
        setCollectionName(profile.collection_name);
        setProfileImageUri(profile.profile_image_url);
        if (!nameEdited.current) setNameInput(profile.collection_name);
        setNameLoaded(true);
      })
      .catch(() => {
        // Offline: fall back to the remembered name.
        if (!nameEdited.current) setNameInput(useCollectionStore.getState().collectionName);
        setNameLoaded(true);
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Public sharing ───────────────────────────────────────────────
  // savedSlug null = sharing off. Inline status text instead of Alert,
  // which silently does nothing on web.
  const [savedSlug, setSavedSlug] = useState<string | null>(null);
  const [slugInput, setSlugInput] = useState('');
  const [shareLoaded, setShareLoaded] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareStatus, setShareStatus] = useState<{ text: string; isError: boolean } | null>(null);
  // Your group's name (null = none, undefined = not known yet). Refreshed
  // whenever Settings is shown again (e.g. back from the Group screen).
  const [groupName, setGroupName] = useState<string | null | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    fetchMyGroup().then((g) => setGroupName(g?.name ?? null)).catch(() => {});
  }, []));
  // Admin row: only for the site's admin (the database decides).
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => { fetchAdminStatus().then((st) => setIsAdmin(st.admin)).catch(() => {}); }, []);
  // What the switch shows. Flips the moment it's tapped; saving happens after
  // (and flips it back if that fails).
  const [sharingOn, setSharingOn] = useState(false);
  const cachedSlug = useCollectionStore((s) => s.shareSlug);
  const setCachedSlug = useCollectionStore((s) => s.setShareSlug);

  const applySlug = (slug: string | null) => {
    setSavedSlug(slug);
    setSharingOn(!!slug);
    setSlugInput(slug ?? '');
    setCachedSlug(slug);
  };

  useEffect(() => {
    // Last known value first (saved in this browser), so a refresh doesn't
    // flash "off"; then confirm with the database. In an effect, not the
    // initial state: the page is pre-rendered without it.
    if (cachedSlug !== undefined) {
      applySlug(cachedSlug);
      setShareLoaded(true);
    }
    fetchMyShareSlug()
      .then(applySlug)
      .catch(() => {})
      .finally(() => setShareLoaded(true));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const saveSlug = async (slug: string | null, successText: string) => {
    setShareBusy(true);
    setShareStatus(null);
    try {
      await updateShareSlug(slug);
      applySlug(slug);
      setShareStatus({ text: successText, isError: false });
      return true;
    } catch (e) {
      setSharingOn(!!savedSlug); // undo the optimistic flip
      setShareStatus({ text: errorMessage(e, 'Could not update sharing.'), isError: true });
      return false;
    } finally {
      setShareBusy(false);
    }
  };

  const handleToggleSharing = async (enabled: boolean) => {
    if (shareBusy) return;
    setSharingOn(enabled);
    if (!enabled) {
      await saveSlug(null, 'Public link is off. Only your group can see your collection.');
      return;
    }
    const candidate = slugify(slugInput || collectionName) || 'mycollection';
    setSlugInput(candidate);
    await saveSlug(candidate, 'Public link is on. Anyone with the link can view your collection.');
  };

  const handleSaveSlug = async () => {
    const candidate = slugify(slugInput);
    if (candidate === savedSlug) return;
    await saveSlug(candidate, 'Link name saved. The old link no longer works.');
  };

  const handleCopyLink = async () => {
    if (!savedSlug) return;
    const url = shareUrl(savedSlug);
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus({ text: 'Link copied.', isError: false });
    } catch {
      setShareStatus({ text: url, isError: false });
    }
  };

  const handleOpenLink = () => {
    if (!savedSlug) return;
    const url = shareUrl(savedSlug);
    window.open(url, '_blank');
  };

  // ── Profile image ────────────────────────────────────────────────
  const handlePickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        notify('Permission Required', 'Please allow access to your photo library in Settings.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled) return;

      const picked = result.assets[0].uri;
      const url = await uploadProfileImage(picked);
      await updateUserProfile({ profile_image_url: url });
      setProfileImageUri(url);
    } catch (e) {
      notify('Error', errorMessage(e, 'Failed to upload image.'));
    }
  };

  const handleRemoveImage = async () => {
    if (!window.confirm('Remove your profile photo?')) return;
    try { await updateUserProfile({ profile_image_url: null }); } catch { /* ignore */ }
    setProfileImageUri(null);
  };

  // ── Collection name ──────────────────────────────────────────────
  const handleSaveName = async () => {
    if (!nameLoaded) return;
    const trimmed = nameInput.trim();
    if (!trimmed) {
      notify('Invalid Name', 'Collection name cannot be empty.');
      return;
    }
    try {
      await updateUserProfile({ collection_name: trimmed });
      setCollectionName(trimmed);
      notify('Saved', 'Collection name updated.');
    } catch (e) {
      notify('Error', errorMessage(e, 'Failed to save name.'));
    }
  };

  // ── Email update ─────────────────────────────────────────────────
  const handleUpdateEmail = async () => {
    const trimmed = emailInput.trim();
    if (!trimmed) {
      notify('Invalid Email', 'Please enter a valid email address.');
      return;
    }
    try {
      await updateEmail(trimmed);
      notify('Email Updated', 'Your email address has been updated.');
    } catch (e) {
      notify('Error', errorMessage(e, 'Failed to update email.'));
    }
  };

  // ── Password update ───────────────────────────────────────────────
  const handleUpdatePassword = async () => {
    if (!newPassword) {
      notify('Enter Password', 'Please enter a new password.');
      return;
    }
    if (newPassword.length < 6) {
      notify('Too Short', 'Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('Mismatch', 'Passwords do not match.');
      return;
    }
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      notify('Password Updated', 'Your password has been changed.');
    } catch (e) {
      notify('Error', errorMessage(e, 'Failed to update password.'));
    }
  };

  // ── Sign out ─────────────────────────────────────────────────────
  const handleSignOut = () => setConfirmSignOut(true);

  const handleDeleteCatalog = () => {
    if (!window.confirm('This will permanently delete all records in your collection. This cannot be undone.')) return;
    if (!window.confirm('Are you absolutely sure? There is no way to recover your catalog.')) return;
    deleteAllUserRecords()
      .then(() => {
        useCollectionStore.getState().setRecords([]);
        useCollectionStore.getState().setLastFetched(0);
      })
      .catch((e) => notify('Error', errorMessage(e, 'Failed to delete catalog.')));
  };

  // ── Delete my account ────────────────────────────────────────────
  const [deletingAccount, setDeletingAccount] = useState(false);
  const handleDeleteAccount = async () => {
    if (deletingAccount) return;
    if (!window.confirm(
      'Delete your Vinyly account?\n\nThis permanently deletes your collection, wish list, photos and album covers, '
      + 'and removes you from your group. It can\'t be undone.\n\nTip: use Export to CSV (backup) first if you might want your list later.',
    )) return;
    const typed = window.prompt('To confirm, type DELETE');
    if ((typed ?? '').trim().toUpperCase() !== 'DELETE') return;
    setDeletingAccount(true);
    try {
      await deleteMyAccount();
      useCollectionStore.getState().clearAll();
      window.alert('Your account has been deleted. Thanks for using Vinyly.');
      await signOutLocal(); // the sign-out listener takes you to the sign-in page
    } catch (e) {
      notify('Error', errorMessage(e, 'Could not delete your account. Nothing was deleted, or only part of it; please try again.'));
    } finally {
      setDeletingAccount(false);
    }
  };

  // ── CSV import ───────────────────────────────────────────────────
  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'application/csv', '*/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;

      const asset = result.assets[0];
      const csvText = await readAsText(asset.uri);
      const parsed = parseCsv(csvText);

      if (parsed.errors.length > 0) {
        notify('Parse Warnings', parsed.errors.slice(0, 3).join('\n'));
      }
      if (parsed.total === 0) {
        notify('No Records Found', 'Make sure the CSV has Artist and Album columns.');
        return;
      }

      setPreview(parsed);
      setImportState('preview');
    } catch (e) {
      notify('Error', errorMessage(e, 'Failed to read file.'));
    }
  };

  // ── CSV export (backup) ──────────────────────────────────────────
  const [exportStatus, setExportStatus] = useState<{ text: string; isError: boolean } | null>(null);
  const [exporting, setExporting] = useState(false);
  const handleExport = async () => {
    setExporting(true);
    setExportStatus(null);
    try {
      // Fresh from the database, so the backup is complete and current.
      const all = await fetchAllRecords();
      if (!all.length) {
        setExportStatus({ text: 'Nothing to export yet.', isError: true });
        return;
      }
      const name = exportFileName(collectionName);
      downloadTextFile(name, buildCollectionCsv(all));
      const wish = all.filter((r) => r.is_wishlist).length;
      setExportStatus({
        text: `Saved ${name}: ${all.length - wish} albums and ${wish} wish-list albums.`,
        isError: false,
      });
    } catch (e) {
      setExportStatus({ text: errorMessage(e, 'Export failed.'), isError: true });
    } finally {
      setExporting(false);
    }
  };

  const runImport = async () => {
    if (!preview) return;
    setImportState('importing');
    try {
      // Skip albums you already have (artist + album, collection and wish list
      // kept apart), so re-importing a backup only adds what's missing.
      const key = (r: { artist: string; album: string; is_wishlist?: boolean }) =>
        `${r.artist.toLowerCase().trim()}|${r.album.toLowerCase().trim()}|${r.is_wishlist ? 'w' : 'c'}`;
      const existing = new Set(records.map(key));
      const newRecords = preview.records.filter((r) => !existing.has(key(r)));
      const skipped = preview.records.length - newRecords.length;
      setSkippedCount(skipped);

      const count = newRecords.length > 0 ? await upsertRecords(newRecords) : 0;
      setImportedCount(count);
      const freshRecords = await fetchAllRecords();
      setRecords(freshRecords);
      setLastFetched(Date.now());
      setImportState('done');
    } catch (e) {
      const msg = e instanceof Error ? e.message
        : (e && typeof e === 'object' && 'message' in e) ? String((e as any).message)
        : JSON.stringify(e);
      notify('Import Failed', msg);
      setImportState('preview');
    }
  };

  const resetImport = () => {
    setPreview(null);
    setImportState('idle');
    setImportedCount(0);
    setSkippedCount(0);
  };

  // ── Album art ────────────────────────────────────────────────────
  const runArtRefresh = async (replaceAll: boolean) => {
    const targets = replaceAll ? records : records.filter((r) => !isUsableCoverUrl(r.album_art_url));
    if (targets.length === 0) {
      notify('All Good', 'No records to update.');
      return;
    }
    setArtState('running');
    setArtProgress({ done: 0, total: targets.length, found: 0 });
    let found = 0;

    for (let i = 0; i < targets.length; i++) {
      const record = targets[i];
      try {
        const artUrl = await findAlbumArt({ artist: record.artist, album: record.album });
        if (artUrl) {
          const saved = await saveCover(record.id, artUrl);
          if (saved) updateStoreRecord(record.id, { album_art_url: saved });
          found++;
        }
      } catch {
        // skip on error, continue
      }
      // No sleep needed: the Discogs client queues and paces every request.
      setArtProgress({ done: i + 1, total: targets.length, found });
    }
    setArtState('done');
  };

  // ── Album details (background enrich-records job) ─────────────────
  const [details, setDetails] = useState<EnrichmentSummary | null>(null);
  useEffect(() => {
    if (!records.length) return;
    fetchEnrichmentSummary(records).then(setDetails).catch(() => {});
  }, [records]);

  const missingArtCount = records.filter((r) => !isUsableCoverUrl(r.album_art_url)).length;
  const isRefreshing = artState === 'running';

  // ── Preview / importing state ────────────────────────────────────
  if (importState === 'preview' || importState === 'importing') {
    return (
      <SafeAreaView style={styles.container} edges={SAFE_NONE}>
        <View style={styles.previewContainer}>
          <View style={styles.previewHeader}>
            <Text style={styles.previewTitle}>Preview</Text>
            <Text style={styles.previewCount}>{preview?.total} records found</Text>
          </View>
          <FlatList
            data={preview?.records.slice(0, 10)}
            keyExtractor={(_, i) => String(i)}
            renderItem={({ item }) => (
              <View style={styles.previewRow}>
                <Text style={styles.previewAlbum} numberOfLines={1}>{item.album}</Text>
                <Text style={styles.previewArtist} numberOfLines={1}>{item.artist}</Text>
              </View>
            )}
            ListFooterComponent={
              preview && preview.total > 10 ? (
                <Text style={styles.moreText}>…and {preview.total - 10} more</Text>
              ) : null
            }
          />
          <View style={styles.previewActions}>
            <TouchableOpacity style={styles.cancelBtn} onPress={resetImport} disabled={importState === 'importing'}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtn, styles.flex, importState === 'importing' && styles.btnDisabled]}
              onPress={runImport}
              disabled={importState === 'importing'}
              activeOpacity={0.8}
            >
              {importState === 'importing' ? (
                <ActivityIndicator color={colors.onAccent} />
              ) : (
                <Text style={styles.primaryBtnText}>Import {preview?.total} Records</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (importState === 'done') {
    return (
      <SafeAreaView style={styles.container} edges={SAFE_NONE}>
        <View style={styles.doneContainer}>
          <Ionicons name="checkmark-circle-outline" size={72} color={colors.success} />
          <Text style={styles.doneHeading}>Import Complete</Text>
          <Text style={styles.doneSub}>{importedCount} album{importedCount !== 1 ? 's' : ''} added to your collection.</Text>
          {skippedCount > 0 && (
            <Text style={styles.doneSub}>{skippedCount} duplicate{skippedCount !== 1 ? 's' : ''} skipped.</Text>
          )}
          <TouchableOpacity style={styles.primaryBtn} onPress={resetImport} activeOpacity={0.8}>
            <Text style={styles.primaryBtnText}>Import Another File</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ── Main settings view ───────────────────────────────────────────
  return (
    <SafeAreaView style={styles.container} edges={SAFE_NONE}>
      <View style={styles.kav}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >

        {/* ── Group: who sees your collection ── */}
        <Text style={styles.sectionLabel}>GROUP</Text>
        <View style={styles.section}>
          <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/group' as any)} activeOpacity={0.7} accessibilityRole="button">
            <Ionicons name="people-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText} numberOfLines={1}>
              {groupName === undefined ? 'Group' : groupName ?? 'Create or join a group'}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>
          {groupName
            ? 'Everyone in your group sees your collection and wish list, and you see theirs. Invite people from here.'
            : 'Your collection is private. Create a group for family and friends, or join one with an invite link.'}
        </Text>

        {isAdmin ? (
          <>
            <Text style={styles.sectionLabel}>ADMIN</Text>
            <View style={styles.section}>
              <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/admin' as any)} activeOpacity={0.7} accessibilityRole="button">
                <Ionicons name="shield-checkmark-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <Text style={styles.sectionRowText} numberOfLines={1}>Admin tools</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={styles.sectionFooter}>Users, groups and background jobs. Asks for the code from your authenticator app.</Text>
          </>
        ) : null}

        {/* ── Collection Profile section ── */}
        <Text style={styles.sectionLabel}>COLLECTION PROFILE</Text>
        <View style={styles.section}>
          <View style={styles.profileRow}>
            <TouchableOpacity onPress={handlePickImage} activeOpacity={0.8}>
              {profileImageUri ? (
                <Thumb uri={profileImageUri} size={72} style={styles.profileImage} />
              ) : (
                <View style={styles.profilePlaceholder}>
                  <Ionicons name="person-outline" size={36} color={colors.textMuted} />
                </View>
              )}
              <View style={styles.profileEditBadge}>
                <Ionicons name="camera" size={12} color="#fff" />
              </View>
            </TouchableOpacity>
            <View style={styles.profileInfo}>
              <Text style={styles.profileLabel}>Collection Photo</Text>
              <Text style={styles.profileSub}>Shown on the loading screen</Text>
              {profileImageUri ? (
                <TouchableOpacity onPress={handleRemoveImage}>
                  <Text style={styles.removeText}>Remove photo</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={handlePickImage}>
                  <Text style={styles.chooseText}>Choose from library</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <View style={styles.sectionDivider} />

          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Collection Name</Text>
            <TextInput
              style={styles.fieldInput}
              value={nameInput}
              onChangeText={(t) => { nameEdited.current = true; setNameInput(t); }}
              editable={nameLoaded}
              placeholder={nameLoaded ? 'e.g. Jones Record Collection' : 'Loading…'}
              placeholderTextColor={colors.textMuted}
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleSaveName}
            />
          </View>
          <View style={styles.sectionDivider} />
          <TouchableOpacity
            style={[styles.actionRow, !nameLoaded && { opacity: 0.4 }]}
            onPress={handleSaveName}
            disabled={!nameLoaded}
            activeOpacity={0.7}
          >
            <Text style={styles.actionText}>Save Name</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>Used on the home screen and loading screen.</Text>

        {/* ── Public link (for people without an account; separate from your group) ── */}
        <View style={[styles.section, styles.shareSection]}>
          <View style={styles.sectionRow}>
            <Ionicons name="globe-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>Public link</Text>
            {shareBusy || !shareLoaded ? <ActivityIndicator size="small" color={colors.textMuted} style={{ marginRight: 8 }} /> : null}
            {/* Hidden until the real state is known: the pre-rendered page can't know it. */}
            {shareLoaded ? <Switch
              value={sharingOn}
              onValueChange={handleToggleSharing}
              disabled={!shareLoaded}
              trackColor={{ false: '#3a3a55', true: colors.accent }}
              thumbColor="#FFFFFF"
              {...({ activeThumbColor: '#FFFFFF' } as object)}
              accessibilityLabel="Public link"
            /> : null}
          </View>

          {sharingOn && savedSlug ? (
            <>
              <View style={styles.sectionDivider} />
              <View style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>Link Name</Text>
                <TextInput
                    style={styles.fieldInput}
                    value={slugInput}
                    onChangeText={(t) => setSlugInput(t.toLowerCase())}
                    placeholder="jonesfamily"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="done"
                    onSubmitEditing={handleSaveSlug}
                  />
                <Text style={styles.slugPreview} numberOfLines={1}>
                  {shareUrl(slugify(slugInput) || savedSlug).replace(/^https?:\/\//, '')}
                </Text>
              </View>
              {slugify(slugInput) !== savedSlug ? (
                <>
                  <View style={styles.sectionDivider} />
                  <TouchableOpacity
                    style={styles.actionRow}
                    onPress={handleSaveSlug}
                    disabled={shareBusy}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.actionText}>Save Link Name</Text>
                  </TouchableOpacity>
                </>
              ) : null}
              <View style={styles.sectionDivider} />
              <TouchableOpacity style={styles.sectionRow} onPress={handleCopyLink} activeOpacity={0.7}>
                <Ionicons name="copy-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <Text style={styles.sectionRowText}>Copy Link</Text>
              </TouchableOpacity>
              <View style={styles.sectionDivider} />
              <TouchableOpacity style={styles.sectionRow} onPress={handleOpenLink} activeOpacity={0.7}>
                <Ionicons name="open-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <Text style={styles.sectionRowText}>View Public Page</Text>
              </TouchableOpacity>
            </>
          ) : null}
        </View>
        {shareStatus ? (
          <Text style={[styles.sectionFooter, shareStatus.isError && styles.shareError]}>
            {shareStatus.text}
          </Text>
        ) : (
          <Text style={styles.sectionFooter}>
            {savedSlug
              ? `Anyone with ${shareUrl(savedSlug).replace(/^https?:\/\//, '')} can view your collection and wish list, without an account.`
              : 'Off: only your group sees your collection. Turn on to get a link you can send to anyone, even people without an account.'}
          </Text>
        )}

        {/* ── Collection Data section ── */}
        <Text style={styles.sectionLabel}>COLLECTION DATA</Text>
        <View style={styles.section}>
          <TouchableOpacity
            style={[styles.sectionRow, exporting && styles.rowDisabled]}
            onPress={handleExport}
            disabled={exporting}
            activeOpacity={0.7}
          >
            <Ionicons name="download-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>{exporting ? 'Preparing…' : 'Export to CSV (backup)'}</Text>
          </TouchableOpacity>
          <View style={styles.sectionDivider} />
          <TouchableOpacity style={styles.sectionRow} onPress={pickFile} activeOpacity={0.7}>
            <Ionicons name="document-text-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>Import from CSV</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
        {exportStatus ? (
          <Text style={[styles.sectionFooter, exportStatus.isError && styles.shareError]}>{exportStatus.text}</Text>
        ) : null}
        <Text style={styles.sectionFooter}>
          Export saves every album and wish-list album (with year, label, Discogs link and cover) as a
          spreadsheet you can open in Excel, Numbers or Google Sheets, and import again later.{'\n'}
          Import needs at least <Text style={styles.mono}>Artist, Album</Text> columns; it also reads
          the export's other columns and skips albums you already have.
        </Text>

        {/* ── Album art section ── */}
        <Text style={styles.sectionLabel}>ALBUM ART</Text>
        <View style={styles.section}>
          {artState === 'running' && (
            <View style={styles.progressBox}>
              <ActivityIndicator color={colors.accent} size="small" />
              <Text style={styles.progressText}>
                {artProgress.done} / {artProgress.total} checked — {artProgress.found} found
              </Text>
            </View>
          )}
          {artState === 'done' && (
            <View style={styles.progressBox}>
              <Ionicons name="checkmark-circle-outline" size={20} color={colors.success} />
              <Text style={styles.progressText}>
                Done — found art for {artProgress.found} of {artProgress.total} records
              </Text>
            </View>
          )}
          <TouchableOpacity
            style={[styles.sectionRow, isRefreshing && styles.rowDisabled]}
            onPress={() => runArtRefresh(false)}
            disabled={isRefreshing}
            activeOpacity={0.7}
          >
            <Ionicons name="image-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>
              {isRefreshing ? 'Fetching…' : `Fetch Missing Art (${missingArtCount})`}
            </Text>
          </TouchableOpacity>
          <View style={styles.sectionDivider} />
          <TouchableOpacity
            style={[styles.sectionRow, isRefreshing && styles.rowDisabled]}
            onPress={() => runArtRefresh(true)}
            disabled={isRefreshing}
            activeOpacity={0.7}
          >
            <Ionicons name="refresh-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>
              Refresh All Art ({records.length})
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>
          Fetches artwork from Discogs for records missing art, or replaces all existing art. Lookups are paced to stay within Discogs' limits, about one album every 1–3 seconds. Covers are saved to Vinyly's own storage automatically.
        </Text>

        {/* ── Album details section ── */}
        {details ? (
          <>
            <Text style={styles.sectionLabel}>ALBUM DETAILS</Text>
            <View style={styles.section}>
              <View style={styles.sectionRow}>
                <Ionicons name="sparkles-outline" size={20} color={colors.success} style={styles.rowIcon} />
                <Text style={styles.sectionRowText}>
                  {details.filled} {details.filled === 1 ? 'album' : 'albums'} filled in automatically
                </Text>
              </View>
              {details.suggested > 0 ? (
                <>
                  <View style={styles.sectionDivider} />
                  <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/review' as never)} activeOpacity={0.7}>
                    <Ionicons name="help-circle-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                    <Text style={styles.sectionRowText}>
                      Review {details.suggested} {details.suggested === 1 ? 'suggestion' : 'suggestions'}
                    </Text>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </>
              ) : null}
              {details.pending > 0 ? (
                <>
                  <View style={styles.sectionDivider} />
                  <View style={styles.sectionRow}>
                    <Ionicons name="time-outline" size={20} color={colors.textMuted} style={styles.rowIcon} />
                    <Text style={styles.sectionRowText}>Still checking {details.pending} {details.pending === 1 ? 'album' : 'albums'}</Text>
                  </View>
                </>
              ) : null}
              {details.noMatch > 0 ? (
                <>
                  <View style={styles.sectionDivider} />
                  <View style={styles.sectionRow}>
                    <Ionicons name="remove-circle-outline" size={20} color={colors.textMuted} style={styles.rowIcon} />
                    <Text style={styles.sectionRowText}>{details.noMatch} couldn't be matched</Text>
                  </View>
                </>
              ) : null}
            </View>
            <Text style={styles.sectionFooter}>
              Vinyly fills in missing years, labels, genres and covers in the background from Discogs and
              MusicBrainz, a few albums a minute. It only fills empty details — nothing you've entered is changed.
            </Text>
          </>
        ) : null}

        {/* ── Account section ── */}
        <Text style={styles.sectionLabel}>ACCOUNT USERNAME</Text>
        <View style={styles.section}>
          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Email Address</Text>
            <TextInput
              style={styles.fieldInput}
              value={emailInput}
              onChangeText={setEmailInput}
              placeholder="Email address"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              autoCorrect={false}
            />
          </View>
          <View style={styles.sectionDivider} />
          <TouchableOpacity style={styles.actionRow} onPress={handleUpdateEmail} activeOpacity={0.7}>
            <Text style={styles.actionText}>Update Email</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>Changing your email may require confirmation.</Text>

        <Text style={[styles.sectionLabel, { marginTop: 16 }]}>ACCOUNT PASSWORD</Text>
        <View style={styles.section}>
          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>New Password</Text>
            <TextInput
              style={styles.fieldInput}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Enter new password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              textContentType="newPassword"
            />
          </View>
          <View style={styles.sectionDivider} />
          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Confirm Password</Text>
            <TextInput
              style={styles.fieldInput}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter new password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              textContentType="newPassword"
            />
          </View>
          <View style={styles.sectionDivider} />
          <TouchableOpacity style={styles.actionRow} onPress={handleUpdatePassword} activeOpacity={0.7}>
            <Text style={styles.actionText}>Update Password</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionLabel}>ABOUT VINYLY</Text>
        <View style={styles.section}>
          <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/privacy' as any)} activeOpacity={0.7}>
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>Privacy Policy</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
          <View style={styles.sectionDivider} />
          <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/terms' as any)} activeOpacity={0.7}>
            <Ionicons name="document-text-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>Terms of Service</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Destructive actions live apart from everyday ones. */}
        <Text style={[styles.sectionLabel, styles.dangerLabel]}>DANGER ZONE</Text>
        <View style={[styles.section, styles.dangerSection]}>
          <TouchableOpacity style={styles.sectionRow} onPress={handleDeleteCatalog} activeOpacity={0.7}>
            <Ionicons name="trash-outline" size={20} color={colors.danger} style={styles.rowIcon} />
            <Text style={[styles.sectionRowText, styles.destructiveText]}>Delete Entire Catalog</Text>
          </TouchableOpacity>
          <View style={styles.sectionDivider} />
          <TouchableOpacity style={styles.sectionRow} onPress={handleDeleteAccount} disabled={deletingAccount} activeOpacity={0.7}>
            <Ionicons name="person-remove-outline" size={20} color={colors.danger} style={styles.rowIcon} />
            <Text style={[styles.sectionRowText, styles.destructiveText]}>{deletingAccount ? 'Deleting your account…' : 'Delete My Account'}</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>
          Delete Entire Catalog removes every album but keeps your account. Delete My Account removes everything: your
          account, albums, wish list, photos and group membership. Neither can be undone.
        </Text>

        <View style={[styles.section, { marginTop: 32 }]}>
          <TouchableOpacity style={styles.sectionRow} onPress={handleSignOut} activeOpacity={0.7}>
            <Ionicons name="log-out-outline" size={20} color={colors.danger} style={styles.rowIcon} />
            <Text style={[styles.sectionRowText, styles.signOutText]}>Sign Out</Text>
          </TouchableOpacity>
        </View>

      </ScrollView>
      </View>

      {confirmSignOut && (
        <View style={styles.confirmOverlay}>
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>Sign Out</Text>
            <Text style={styles.confirmMsg}>Are you sure you want to sign out?</Text>
            <View style={styles.confirmActions}>
              <TouchableOpacity style={styles.confirmCancel} onPress={() => setConfirmSignOut(false)}>
                <Text style={styles.confirmCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.confirmDestructive} onPress={async () => {
                setConfirmSignOut(false);
                try { await signOut(); } catch { /* _layout handles redirect */ }
              }}>
                <Text style={styles.confirmDestructiveText}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  kav: { flex: 1 },
  scroll: { ...column(), padding: 16, paddingBottom: 48 },

  sectionLabel: { ...type.section, fontSize: 12, marginTop: 28, marginBottom: 8, marginLeft: 4 },
  sectionFooter: { fontSize: 12, color: colors.textMuted, marginTop: 8, marginLeft: 4, lineHeight: 17 },
  section: { backgroundColor: colors.card, borderRadius: radius.md, overflow: 'hidden' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, ...webHover },
  sectionRowText: { flex: 1, fontSize: 16, color: colors.text },
  destructiveText: { color: colors.danger },
  sectionDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 16 },
  rowIcon: { marginRight: 12 },
  rowDisabled: { opacity: 0.4 },
  dangerLabel: { color: colors.danger, marginTop: 40 },
  dangerSection: { borderWidth: 1, borderColor: 'rgba(255,107,107,0.3)', backgroundColor: colors.dangerSoft },

  // Sharing
  shareSection: { marginTop: 12 },
  slugPreview: { fontSize: 13, color: colors.accent, marginTop: 8 },
  shareError: { color: colors.danger },

  // Profile
  profileRow: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 },
  profileImage: { width: 72, height: 72, borderRadius: 36 },
  profilePlaceholder: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.placeholder, alignItems: 'center', justifyContent: 'center' },
  profileEditBadge: {
    position: 'absolute', bottom: 0, right: 0, width: 24, height: 24, borderRadius: 12,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.card,
  },
  profileInfo: { flex: 1, gap: 2 },
  profileLabel: { fontSize: 16, fontWeight: '600', color: colors.text },
  profileSub: { fontSize: 13, color: colors.textMuted },
  chooseText: { fontSize: 14, color: colors.accent, marginTop: 6, fontWeight: '600' },
  removeText: { fontSize: 14, color: colors.danger, marginTop: 6 },

  // Field rows (label + input)
  fieldRow: { paddingHorizontal: 16, paddingVertical: 12 },
  fieldLabel: { ...type.section, fontSize: 11, marginBottom: 8 },
  fieldInput: {
    fontSize: 16, color: colors.text, backgroundColor: colors.bg, borderRadius: 10,
    borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 11,
  },

  // Action button rows
  actionRow: { paddingVertical: 14, alignItems: 'center', ...webHover },
  actionText: { fontSize: 16, color: colors.accent, fontWeight: '600' },

  // Progress
  progressBox: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  progressText: { fontSize: 14, color: colors.textSecondary, flex: 1 },

  // Buttons
  primaryBtn: {
    flexDirection: 'row', backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: 14,
    paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center', gap: 8, ...webHover,
  },
  primaryBtnText: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
  btnDisabled: { opacity: 0.4 },
  flex: { flex: 1 },
  cancelBtn: { paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center', ...webHover },
  cancelBtnText: { color: colors.textSecondary, fontSize: 16 },

  // Preview
  previewContainer: { ...column(), flex: 1, padding: 16, gap: 12 },
  previewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  previewTitle: { ...type.heading },
  previewCount: { fontSize: 14, color: colors.textMuted },
  previewRow: { backgroundColor: colors.card, borderRadius: radius.sm, padding: 12, marginBottom: 6 },
  previewAlbum: { fontSize: 15, fontWeight: '600', color: colors.text },
  previewArtist: { fontSize: 13, color: colors.textSecondary },
  moreText: { textAlign: 'center', color: colors.textMuted, fontSize: 13, paddingVertical: 8 },
  previewActions: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 8 },

  // Done
  doneContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 },
  doneHeading: { ...type.title },
  doneSub: { fontSize: 15, color: colors.textSecondary, textAlign: 'center' },

  mono: { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12, color: colors.textSecondary },
  signOutText: { color: colors.danger },

  confirmOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 32,
  },
  confirmBox: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 24, width: '100%', maxWidth: 340, gap: 12 },
  confirmTitle: { ...type.heading, textAlign: 'center' },
  confirmMsg: { fontSize: 15, color: colors.textSecondary, textAlign: 'center', lineHeight: 22 },
  confirmActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  confirmCancel: { flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', ...webHover },
  confirmCancelText: { fontSize: 16, color: colors.text },
  confirmDestructive: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', ...webHover },
  confirmDestructiveText: { fontSize: 16, color: '#fff', fontWeight: '700' },
});
