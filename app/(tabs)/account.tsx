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
import { DataCredits } from '../../src/components/DataCredits';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '../../src/components/ContactLink';
import { parseCsv, ImportPreview, MAX_IMPORT } from '../../src/services/csvImport';
import {
  upsertRecords,
  fetchAllRecords,
  signOut,
  updateUserProfile,
  uploadProfileImage,
  getCurrentUser,
  deleteAllUserRecords,
  deleteMyAccount,
  signOutLocal,
  fetchMyShareSlug,
  fetchUserProfile,
  updateShareSlug,
  slugify,
  shareUrl,
  fetchEnrichmentSummary,
  EnrichmentSummary,
} from '../../src/services/supabase';
import { useCollectionStore } from '../../src/store/collectionStore';
import { notify, errorMessage } from '../../src/services/notify';
import { buildCollectionCsv, exportFileName } from '../../src/services/csvExport';
import { downloadTextFile } from '../../src/services/download';
import { colors, column, radius, type, webHover, SAFE_NONE } from '../../src/theme';
import { Thumb } from '../../src/components/Thumb';
import { fetchAdminStatus, fetchMyGroup } from '../../src/services/supabase';

type ImportState = 'idle' | 'preview' | 'importing' | 'done';


export default function SettingsScreen() {
  const [importState, setImportState] = useState<ImportState>('idle');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importedCount, setImportedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);

  const records = useCollectionStore((s) => s.records);
  const setRecords = useCollectionStore((s) => s.setRecords);
  const setLastFetched = useCollectionStore((s) => s.setLastFetched);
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
  const [email, setEmail] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  useEffect(() => {
    getCurrentUser()
      .then((user) => { if (user?.email) setEmail(user.email); })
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
  const [groupSize, setGroupSize] = useState(0);
  useFocusEffect(useCallback(() => {
    fetchMyGroup().then((g) => { setGroupName(g?.name ?? null); setGroupSize(g?.members?.length ?? 0); }).catch(() => {});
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
    // Pick a free link name: new accounts are all "My Record Collection", so
    // "myrecordcollection" is usually taken — try "-2", "-3"… (bug found by
    // the owner, Nov 30 2026: the switch failed and flipped back off, with no
    // way to choose another name).
    const base = (slugify(slugInput || collectionName) || 'mycollection').slice(0, 36).replace(/-$/, '');
    setShareBusy(true);
    setShareStatus(null);
    try {
      for (let n = 1; n <= 30; n++) {
        const candidate = n === 1 ? base : `${base}-${n}`;
        try {
          await updateShareSlug(candidate);
          applySlug(candidate);
          setShareStatus({ text: 'Public link is on. Anyone with the link can view your collection.', isError: false });
          return;
        } catch (e) {
          if (!/already taken/i.test(errorMessage(e, ''))) throw e;
        }
      }
      throw new Error('Couldn’t find a free link name. Change your collection name and try again.');
    } catch (e) {
      setSharingOn(!!savedSlug);
      setShareStatus({ text: errorMessage(e, 'Could not turn on the public link.'), isError: true });
    } finally {
      setShareBusy(false);
    }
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
      setEditingName(false);
    } catch (e) {
      notify('Error', errorMessage(e, 'Failed to save name.'));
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
      // Imports add at most 500 albums at a time (also protects against
      // runaway files; the database separately allows 600 additions an hour).
      if (newRecords.length > MAX_IMPORT) {
        notify('Too many albums', `Imports can add up to ${MAX_IMPORT} albums at a time, and this file has ${newRecords.length.toLocaleString('en-US')} new ones. Split it into files of ${MAX_IMPORT} rows or fewer and import them one at a time, about an hour apart.`);
        setImportState('preview');
        return;
      }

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

  // ── Album details (background enrich-records job) ─────────────────
  const [details, setDetails] = useState<EnrichmentSummary | null>(null);
  useEffect(() => {
    if (!records.length) return;
    fetchEnrichmentSummary(records).then(setDetails).catch(() => {});
  }, [records]);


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
  // Order (Nov 30 2026 clean-up): profile, group, sharing, your collection,
  // account (email & password, sign out), admin, about, Danger Zone last.
  const chevron = <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />;
  return (
    <SafeAreaView style={styles.container} edges={SAFE_NONE}>
      <View style={styles.kav}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >

        {/* ── Profile card: photo, collection name, email ── */}
        <View style={[styles.section, styles.profileCard]}>
          <TouchableOpacity onPress={handlePickImage} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Change collection photo">
            {profileImageUri ? (
              <Thumb uri={profileImageUri} size={72} style={styles.profileImage} />
            ) : (
              <View style={styles.profilePlaceholder}>
                <Ionicons name="person-outline" size={34} color={colors.textMuted} />
              </View>
            )}
            <View style={styles.profileEditBadge}>
              <Ionicons name="camera" size={12} color={colors.text} />
            </View>
          </TouchableOpacity>
          <View style={styles.profileInfo}>
            {editingName ? (
              <>
                <TextInput
                  style={styles.nameInput}
                  value={nameInput}
                  onChangeText={(t) => { nameEdited.current = true; setNameInput(t); }}
                  autoFocus
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={handleSaveName}
                  placeholder="Collection name"
                  placeholderTextColor={colors.textMuted}
                  maxLength={60}
                  accessibilityLabel="Collection name"
                />
                <View style={styles.nameActions}>
                  <TouchableOpacity onPress={handleSaveName} accessibilityRole="button" style={webHover}>
                    <Text style={styles.linkStrong}>Save</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => { setEditingName(false); setNameInput(collectionName); nameEdited.current = false; }} accessibilityRole="button" style={webHover}>
                    <Text style={styles.linkMuted}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <TouchableOpacity
                onPress={() => { if (nameLoaded) setEditingName(true); }}
                disabled={!nameLoaded}
                style={[styles.nameRow, webHover]}
                accessibilityRole="button"
                accessibilityLabel="Edit collection name"
              >
                <Text style={styles.profileName} numberOfLines={2}>{nameLoaded ? (nameInput || collectionName) : '…'}</Text>
                <Ionicons name="pencil" size={14} color={colors.textMuted} />
              </TouchableOpacity>
            )}
            {email ? <Text style={styles.profileEmail} numberOfLines={1}>{email}</Text> : null}
            {profileImageUri && !editingName ? (
              <TouchableOpacity onPress={handleRemoveImage} accessibilityRole="button" style={webHover}>
                <Text style={styles.linkMuted}>Remove photo</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
        <Text style={styles.sectionFooter}>Your photo and name show on your Collection and in Explore.</Text>

        {/* ── Group: who sees your collection ── */}
        <Text style={styles.sectionLabel}>GROUP</Text>
        <View style={styles.section}>
          <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/group' as any)} activeOpacity={0.7} accessibilityRole="button">
            <Ionicons name="people-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText} numberOfLines={1}>
              {groupName === undefined ? 'Group' : groupName ?? 'Create or join a group'}
            </Text>
            {groupName ? <Text style={styles.rowValue}>{groupSize} {groupSize === 1 ? 'person' : 'people'}</Text> : null}
            {chevron}
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>
          {groupName ? 'You and your group see each other’s collections and wish lists.' : 'Your collection is private until you join a group.'}
        </Text>

        {/* ── Sharing: public link for people without an account ── */}
        <Text style={styles.sectionLabel}>SHARING</Text>
        <View style={styles.section}>
          <View style={styles.sectionRow}>
            <Ionicons name="globe-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>Public link</Text>
            {shareBusy || !shareLoaded ? <ActivityIndicator size="small" color={colors.textMuted} style={{ marginRight: 8 }} /> : null}
            {/* Hidden until the real state is known: the pre-rendered page can't know it. */}
            {shareLoaded ? <Switch
              value={sharingOn}
              onValueChange={handleToggleSharing}
              disabled={!shareLoaded}
              trackColor={{ false: colors.cardRaised, true: colors.accent }}
              thumbColor={colors.text}
              {...({ activeThumbColor: colors.text } as object)}
              accessibilityLabel="Public link"
            /> : null}
          </View>

          {sharingOn && savedSlug ? (
            <>
              <View style={styles.sectionDivider} />
              <View style={styles.fieldRow}>
                <View style={styles.slugRow}>
                  <Text style={styles.slugPrefix}>vinyly.ai/c?u=</Text>
                  <TextInput
                    style={[styles.fieldInput, styles.slugInput]}
                    value={slugInput}
                    onChangeText={(t) => setSlugInput(t.toLowerCase())}
                    placeholder="yourname"
                    placeholderTextColor={colors.textMuted}
                    maxLength={60}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="done"
                    onSubmitEditing={handleSaveSlug}
                    accessibilityLabel="Link name"
                  />
                  {slugify(slugInput) !== savedSlug ? (
                    <TouchableOpacity onPress={handleSaveSlug} disabled={shareBusy} accessibilityRole="button" style={webHover}>
                      <Text style={styles.linkStrong}>Save</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
              <View style={styles.sectionDivider} />
              <TouchableOpacity style={styles.sectionRow} onPress={handleCopyLink} activeOpacity={0.7}>
                <Ionicons name="copy-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <Text style={styles.sectionRowText}>Copy link</Text>
              </TouchableOpacity>
              <View style={styles.sectionDivider} />
              <TouchableOpacity style={styles.sectionRow} onPress={handleOpenLink} activeOpacity={0.7}>
                <Ionicons name="open-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <Text style={styles.sectionRowText}>View public page</Text>
              </TouchableOpacity>
            </>
          ) : null}
        </View>
        <Text style={[styles.sectionFooter, shareStatus?.isError && styles.shareError]}>
          {shareStatus?.text ?? (savedSlug
            ? 'Anyone with the link can view your collection and wish list, no account needed.'
            : 'Turn on for a link you can send to people without an account.')}
        </Text>

        {/* ── Your collection: backup, import, suggestions to review ── */}
        <Text style={styles.sectionLabel}>YOUR COLLECTION</Text>
        <View style={styles.section}>
          {details && details.suggested > 0 ? (
            <>
              <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/review' as never)} activeOpacity={0.7} accessibilityRole="button">
                <Ionicons name="sparkles-outline" size={20} color={colors.gold} style={styles.rowIcon} />
                <Text style={styles.sectionRowText}>
                  Review {details.suggested} suggested album {details.suggested === 1 ? 'detail' : 'details'}
                </Text>
                {chevron}
              </TouchableOpacity>
              <View style={styles.sectionDivider} />
            </>
          ) : null}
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
            {chevron}
          </TouchableOpacity>
        </View>
        <Text style={[styles.sectionFooter, exportStatus?.isError && styles.shareError]}>
          {exportStatus?.text ?? 'A spreadsheet backup of everything, which you can import again later.'}
        </Text>

        {/* ── Account ── */}
        <Text style={styles.sectionLabel}>ACCOUNT</Text>
        <View style={styles.section}>
          <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/account-security' as any)} activeOpacity={0.7} accessibilityRole="button">
            <Ionicons name="key-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>Email & password</Text>
            {chevron}
          </TouchableOpacity>
          <View style={styles.sectionDivider} />
          <TouchableOpacity style={styles.sectionRow} onPress={handleSignOut} activeOpacity={0.7} accessibilityRole="button">
            <Ionicons name="log-out-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>Sign out</Text>
          </TouchableOpacity>
        </View>

        {isAdmin ? (
          <>
            <Text style={styles.sectionLabel}>ADMIN</Text>
            <View style={styles.section}>
              <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/admin' as any)} activeOpacity={0.7} accessibilityRole="button">
                <Ionicons name="shield-checkmark-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <Text style={styles.sectionRowText} numberOfLines={1}>Admin tools</Text>
                {chevron}
              </TouchableOpacity>
            </View>
          </>
        ) : null}

        <Text style={styles.sectionLabel}>ABOUT VINYLY</Text>
        <View style={styles.section}>
          <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/privacy' as any)} activeOpacity={0.7}>
            <Ionicons name="lock-closed-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>Privacy Policy</Text>
            {chevron}
          </TouchableOpacity>
          <View style={styles.sectionDivider} />
          <TouchableOpacity style={styles.sectionRow} onPress={() => router.push('/terms' as any)} activeOpacity={0.7}>
            <Ionicons name="document-text-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>Terms of Service</Text>
            {chevron}
          </TouchableOpacity>
          <View style={styles.sectionDivider} />
          <TouchableOpacity style={styles.sectionRow} onPress={() => { if (typeof window !== 'undefined') window.location.href = SUPPORT_MAILTO; }} activeOpacity={0.7} accessibilityRole="link">
            <Ionicons name="mail-outline" size={20} color={colors.accent} style={styles.rowIcon} />
            <Text style={styles.sectionRowText}>Contact support</Text>
            <Text style={styles.rowValue} numberOfLines={1}>{SUPPORT_EMAIL}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.credits}><DataCredits /></View>

        {/* Destructive actions last, apart from everything else. */}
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
          Delete Entire Catalog removes your albums but keeps your account. Delete My Account removes everything. Neither can be undone.
        </Text>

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
  credits: { marginTop: 8, marginHorizontal: 4 },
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
  dangerSection: { borderWidth: 1, borderColor: colors.dangerSoft, backgroundColor: colors.dangerSoft },

  // Sharing
  shareError: { color: colors.danger },

  // Profile
  profileCard: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16, marginTop: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  profileName: { ...type.heading, flexShrink: 1 },
  profileEmail: { ...type.secondary },
  nameInput: {
    fontSize: 17, fontWeight: '700', color: colors.text, backgroundColor: colors.bg, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, paddingVertical: 8,
  },
  nameActions: { flexDirection: 'row', gap: 18, marginTop: 4 },
  linkStrong: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  linkMuted: { color: colors.textSecondary, fontSize: 14, marginTop: 2 },
  rowValue: { ...type.secondary, marginRight: 6 },
  slugRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  slugPrefix: { ...type.secondary },
  slugInput: { flex: 1, paddingVertical: 8 },
  profileImage: { width: 72, height: 72, borderRadius: 36 },
  profilePlaceholder: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.placeholder, alignItems: 'center', justifyContent: 'center' },
  profileEditBadge: {
    position: 'absolute', bottom: 0, right: 0, width: 24, height: 24, borderRadius: 12,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.card,
  },
  profileInfo: { flex: 1, gap: 2 },

  // Field rows (label + input)
  fieldRow: { paddingHorizontal: 16, paddingVertical: 12 },
  fieldInput: {
    fontSize: 16, color: colors.text, backgroundColor: colors.bg, borderRadius: 10,
    borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 11,
  },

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
