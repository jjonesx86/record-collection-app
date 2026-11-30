import { createClient, AuthChangeEvent, Session } from '@supabase/supabase-js';
import { readAsBase64 } from './fileSystem';
import { prepareCoverPhoto } from './coverPhoto';
import { Track, VinylRecord } from '../types';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

let _client: ReturnType<typeof createClient> | null = null;

/**
 * fetch with a time limit, so a bad connection shows an error instead of a
 * spinner that never stops. Database and sign-in calls get 20 s; storage
 * uploads and edge functions (cover copying) get 90 s.
 */
const timedFetch: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const ms = /\/(rest|auth)\/v1\//.test(url) ? 20_000 : 90_000;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, ms);
  const outer = init?.signal;
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return fetch(input, { ...init, signal: controller.signal })
    .catch((e) => {
      // supabase-js shows errors as "<name>: <message>".
      if (timedOut) throw Object.assign(new Error('The connection timed out. Check your internet and try again.'), { name: 'Connection problem' });
      throw e;
    })
    .finally(() => clearTimeout(timer));
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any {
  if (!_client) {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      throw new Error('Missing Supabase env vars. Check your .env file.');
    }
    _client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
      global: { fetch: timedFetch },
    });
  }
  return _client;
}

// ── Auth ─────────────────────────────────────────────────────────────────────

/**
 * Create an account through edge function `sign-up`, which checks the
 * Turnstile captcha (Supabase's own captcha is off: it would cover sign-in
 * too) and then calls Supabase's normal sign-up. The Auth hook "Before User
 * Created" refuses accounts that skip the function.
 * `session` is null when Supabase requires email confirmation (on since
 * Nov 29, 2026): the email's link signs them in at `nextPath`. The profile row
 * is created by a database trigger (handle_new_user).
 */
export async function signUp(email: string, password: string, captchaToken?: string | null, nextPath = '/') {
  const { data, error } = await db().functions.invoke('sign-up', {
    method: 'POST',
    // The confirmation email's link signs them in on this page (the invite
    // they came from, or their Collection). Allowed by Supabase's redirect
    // list (https://vinyly.ai/**).
    body: { email, password, captchaToken: captchaToken ?? '', redirectTo: `${siteOrigin()}${nextPath}` },
  });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? 'Sign up failed.');
  }
  // With email confirmation off, Supabase answers with a session: keep it.
  const d = data as { access_token?: string; refresh_token?: string } | null;
  if (d?.access_token && d.refresh_token) {
    const { data: s, error: e } = await db().auth.setSession({ access_token: d.access_token, refresh_token: d.refresh_token });
    if (e) throw e;
    return { session: s.session };
  }
  return { session: null as Session | null };
}

export async function signIn(email: string, password: string) {
  const { data, error } = await db().auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await db().auth.signOut();
  if (error) throw error;
}

/** Forget the session on this device only (e.g. after the account is gone). */
export async function signOutLocal() {
  await db().auth.signOut({ scope: 'local' }).catch(() => {});
}

/**
 * Permanently delete your account (edge function delete-account): leaves your
 * group, deletes your photos and covers in Storage, then the account — the
 * database removes your records, wish list and profile with it. Call
 * signOutLocal() afterwards.
 */
export async function deleteMyAccount(): Promise<void> {
  const { data, error } = await db().functions.invoke('delete-account', { method: 'POST' });
  if (error) {
    // The function's own message (e.g. "leave group: …") when there is one.
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? error.message ?? 'Could not delete your account.');
  }
  if (!(data as { deleted?: boolean } | null)?.deleted) throw new Error('Could not delete your account.');
}

export async function updateEmail(email: string): Promise<void> {
  const { error } = await db().auth.updateUser({ email });
  if (error) throw error;
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await db().auth.updateUser({ password });
  if (error) throw error;
}

/** This site's origin (https://vinyly.ai during static pre-render, which has no window). */
function siteOrigin(): string {
  return typeof window !== 'undefined' ? window.location.origin : 'https://vinyly.ai';
}

/** Where password-reset emails send people. Must be in Supabase Auth → URL Configuration → Redirect URLs. */
function passwordResetUrl(): string {
  return `${siteOrigin()}/auth/reset`;
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await db().auth.resetPasswordForEmail(email, { redirectTo: passwordResetUrl() });
  if (error) throw error;
}

/** Current session from local storage (no network call). Waits for any auth tokens in the URL to be processed. */
export async function getSession(): Promise<Session | null> {
  const { data: { session } } = await db().auth.getSession();
  return session;
}

/**
 * The signed-in user from the saved session: no network request. (getUser()
 * asks the auth server every time, which added a round trip to every screen.)
 * Fine for deciding what to show and which user_id to write: the database
 * checks the session token itself (RLS), so a stale/forged session can't
 * read or write anything it shouldn't.
 */
export async function getCurrentUser() {
  const { data: { session } } = await db().auth.getSession();
  return session?.user ?? null;
}

export function onAuthStateChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void
) {
  return db().auth.onAuthStateChange(callback);
}

// ── User profile ──────────────────────────────────────────────────────────────

export interface UserProfile {
  collection_name: string;
  profile_image_url: string | null;
}

// ── Public link ───────────────────────────────────────────────────────────────
// Optional, for people without an account: when a profile has a url_slug,
// anyone with the link can view the collection, signed out, at /c?u=<slug>
// (a query param because the site is a static export). It does NOT affect
// who sees you in the app — that's your group (see Groups below). Slugs are
// stored lowercase (unique index on lower(url_slug)); off = url_slug null.

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/;

/** "Jones Family Records!" → "jonesfamilyrecords" */
export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

export function shareUrl(slug: string): string {
  return `${siteOrigin()}/c?u=${encodeURIComponent(slug)}`;
}

export async function fetchMyShareSlug(): Promise<string | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const { data, error } = await db()
    .from('user_profiles')
    .select('url_slug')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw error;
  return data?.url_slug ?? null;
}

/** Set (enable) or clear (disable, pass null) the current user's public link name. */
export async function updateShareSlug(slug: string | null): Promise<void> {
  const user = await getCurrentUser();
  if (!user) throw new Error('Not authenticated');
  if (slug !== null && !SLUG_PATTERN.test(slug)) {
    throw new Error('Use 3–40 lowercase letters, numbers or hyphens.');
  }
  const { error } = await db()
    .from('user_profiles')
    .upsert({ user_id: user.id, url_slug: slug, updated_at: new Date().toISOString() });
  if (error) {
    if (error.code === '23505') throw new Error('That link name is already taken. Try another.');
    throw error;
  }
}

export interface PublicCollection {
  ownerId: string;
  collectionName: string;
  profileImageUrl: string | null;
  records: VinylRecord[];
}

// Remembered for this browser tab, so going back and forth between Explore
// and a collection shows it instantly (then refreshes in the background).
const publicCache = new Map<string, PublicCollection>();
let sharedCache: SharedCollection[] | null = null;

export function cachedPublicCollection(slug: string): PublicCollection | null {
  return publicCache.get(slug.toLowerCase()) ?? null;
}

/**
 * Read-only collection for the public /c?u=<slug> page. Works signed out.
 * One request (RPC public_collection). Tracklists are left out to keep it
 * small — fetchTracklist() gets one when an album is opened.
 */
export async function fetchPublicCollection(slug: string): Promise<PublicCollection | null> {
  const { data, error } = await db().rpc('public_collection', { slug: slug.toLowerCase() });
  if (error) throw error;
  if (!data) {
    publicCache.delete(slug.toLowerCase());
    return null;
  }
  const result: PublicCollection = {
    ownerId: data.user_id,
    collectionName: data.collection_name,
    profileImageUrl: data.profile_image_url,
    records: data.records ?? [],
  };
  publicCache.set(slug.toLowerCase(), result);
  return result;
}

/** The saved tracklist as stored: null = not looked up yet, [] = none found. */
export async function fetchSavedTracklist(recordId: string): Promise<Track[] | null> {
  const { data, error } = await db().from('records').select('tracklist').eq('id', recordId).maybeSingle();
  if (error) throw error;
  return (data?.tracklist as Track[] | null) ?? null;
}

/**
 * Tracklist for the album sheet on someone's collection page: your group's
 * albums, or a collection with a public link (works signed out). RPC
 * collection_tracklist, since visitors can't read records directly.
 */
export async function fetchTracklist(recordId: string): Promise<Track[]> {
  const { data, error } = await db().rpc('collection_tracklist', { p_record: recordId });
  if (error) throw error;
  return (data as Track[] | null) ?? [];
}

/**
 * A group member's collection (in the app, /c?id=<user id>): same shape as a
 * public page, but needs no public link. RPC member_collection returns
 * nothing for people outside your group.
 */
export async function fetchMemberCollection(userId: string): Promise<PublicCollection | null> {
  const { data, error } = await db().rpc('member_collection', { p_user: userId });
  if (error) throw error;
  const key = `id:${userId}`;
  if (!data) {
    publicCache.delete(key);
    return null;
  }
  const result: PublicCollection = {
    ownerId: data.user_id,
    collectionName: data.collection_name,
    profileImageUrl: data.profile_image_url,
    records: data.records ?? [],
  };
  publicCache.set(key, result);
  return result;
}

export function cachedMemberCollection(userId: string): PublicCollection | null {
  return publicCache.get(`id:${userId}`) ?? null;
}

/** In-app link to someone's collection (optionally opening one album). */
export function collectionHref(userId: string, recordId?: string): string {
  return `/c?id=${encodeURIComponent(userId)}${recordId ? `&a=${encodeURIComponent(recordId)}` : ''}`;
}

// ── Groups ────────────────────────────────────────────────────────────────────
// Collections are private; you see (everything of) the people in your group.
// One group per person for now. All changes go through database functions
// (create_group, join_group, …) that check who may do what.

export interface GroupMember {
  user_id: string;
  collection_name: string;
  profile_image_url: string | null;
  joined_at: string;
  albums: number;
}

export interface Group {
  id: string;
  name: string;
  owner_id: string | null;
  invite_code: string;
  members: GroupMember[];
}

/** Explore, Shop, who-has-it etc. are cached per tab; group changes reset them. */
function groupChanged() {
  sharedCache = null;
  publicCache.clear();
}

async function groupRpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const fetchMyGroup = () => groupRpc<Group | null>('my_group');

export async function createGroup(name: string): Promise<Group> {
  const g = await groupRpc<Group>('create_group', { p_name: name.trim() });
  groupChanged();
  return g;
}

/** Thrown by joinGroup when you're already in another group (pass switchGroups to leave it). */
export class AlreadyInGroupError extends Error {
  constructor(public currentGroup: string) { super(`You're in ${currentGroup}.`); }
}

export async function joinGroup(code: string, switchGroups = false): Promise<Group> {
  try {
    const g = await groupRpc<Group>('join_group', { p_code: code, p_switch: switchGroups });
    groupChanged();
    return g;
  } catch (e) {
    const m = /ALREADY_IN_GROUP:(.*)/.exec((e as { message?: string } | null)?.message ?? '');
    if (m) throw new AlreadyInGroupError(m[1]);
    throw e;
  }
}

export async function leaveGroup(): Promise<void> {
  await groupRpc('leave_group');
  groupChanged();
}

export async function removeGroupMember(userId: string): Promise<Group> {
  const g = await groupRpc<Group>('remove_group_member', { p_user: userId });
  groupChanged();
  return g;
}

export const renameGroup = (name: string) => groupRpc<Group>('rename_group', { p_name: name.trim() });
export const resetGroupInvite = () => groupRpc<Group>('reset_group_invite');
export const transferGroupOwnership = (userId: string) => groupRpc<Group>('transfer_group_ownership', { p_user: userId });

export async function deleteGroup(): Promise<void> {
  await groupRpc('delete_group');
  groupChanged();
}

/** Name and size of the group an invite code is for (works signed out). */
export const fetchGroupPreview = (code: string) =>
  groupRpc<{ name: string; members: number } | null>('group_preview', { p_code: code });

export function inviteUrl(code: string): string {
  return `${siteOrigin()}/join?code=${encodeURIComponent(code)}`;
}

// ── Explore: activity feed and "who has it" ─────────────────────────────────

export interface ActivityItem {
  record_id: string;
  user_id: string;
  artist: string;
  album: string;
  album_art_url: string | null;
  is_wishlist: boolean;
  created_at: string;
  collection_name: string;
  slug: string | null;
  profile_image_url: string | null;
}

export interface FamilyEvent {
  record_id: string;
  user_id: string;
  collection_name: string;
  slug: string | null;
  profile_image_url: string | null;
  artist: string;
  album: string;
  album_art_url: string | null;
  is_wishlist: boolean;
  created_at: string;
  moved_from_wishlist_at: string | null;
  /** normalised "artist|album" for matching across collections */
  match_key: string;
}

/** Every album in shared collections plus your own, oldest first (RPC family_events). */
export async function fetchFamilyEvents(): Promise<FamilyEvent[]> {
  const { data, error } = await db().rpc('family_events');
  if (error) throw error;
  return (data ?? []) as FamilyEvent[];
}

// ── Apple Music album links ─────────────────────────────────────────────────
// Edge function apple-music finds the album on Apple Music (iTunes Search API;
// remembered server-side). Apple's search links open the iPhone Music app
// without the search, so the "Listen:" row links to the album instead.
const appleCache = new Map<string, Promise<string | null>>();

/** The album's Apple Music page (or the artist's), or null when Apple doesn't have it. */
export function fetchAppleMusicUrl(artist: string, album: string): Promise<string | null> {
  const key = `${artist.trim().toLowerCase()}|${album.trim().toLowerCase()}`;
  const cached = appleCache.get(key);
  if (cached) return cached;
  const p: Promise<string | null> = db().functions.invoke('apple-music', { method: 'POST', body: { artist, album } })
    .then(({ data, error }: { data: { url?: string | null } | null; error: unknown }) => (error ? null : data?.url ?? null))
    .catch(() => null);
  appleCache.set(key, p);
  return p;
}

/**
 * Last-resort cover: Apple's official art (1000 px) for a sure match — same
 * artist, same title — via edge function apple-music. null if none.
 */
export async function fetchAppleCover(artist: string, album: string): Promise<string | null> {
  try {
    const { data, error } = await db().functions.invoke('apple-music', { method: 'POST', body: { artist, album, cover: true } });
    return error ? null : (data as { art?: string | null } | null)?.art ?? null;
  } catch {
    return null;
  }
}

// ── Gift claiming ("I'm getting this") ──────────────────────────────────────
// Claims on the wish lists of the other people in your group. The database
// never returns claims on your own wish list, so the surprise stays a surprise.
export type GiftClaim = { record_id: string; claimer_id: string; claimer_name: string; claimed_at: string };

export async function fetchGiftClaims(): Promise<GiftClaim[]> {
  const { data, error } = await db().rpc('group_gift_claims');
  if (error) throw error;
  return (data ?? []) as GiftClaim[];
}

/** "I'm getting this": claim someone's wish-list album (throws if someone else already has). */
export async function claimGift(recordId: string): Promise<void> {
  const { error } = await db().rpc('claim_gift', { p_record: recordId });
  if (error) throw error;
}

export async function unclaimGift(recordId: string): Promise<void> {
  const { error } = await db().rpc('unclaim_gift', { p_record: recordId });
  if (error) throw error;
}

/** Random covers from shared collections, balanced across collections (sign-in background). */
export async function fetchCoverWall(max = 36): Promise<string[]> {
  const { data, error } = await db().rpc('cover_wall', { max_rows: max });
  if (error) throw error;
  return ((data ?? []) as { album_art_url: string }[]).map((r) => r.album_art_url);
}

export interface ExampleCollection { slug: string; name: string }
let examplePromise: Promise<ExampleCollection | null> | null = null;
/**
 * The site owner's collection's current public link name, for "See an
 * example collection" (/c?u=example): RPC example_collection, null while
 * their public link is off. (The landing page's covers are built in.)
 */
export function fetchExampleCollection(): Promise<ExampleCollection | null> {
  if (!examplePromise) {
    examplePromise = (async () => {
      const { data, error } = await db().rpc('example_collection');
      if (error) throw error;
      return (data as ExampleCollection | null) ?? null;
    })();
    examplePromise.catch(() => { examplePromise = null; });
  }
  return examplePromise;
}

export interface WhoHas {
  user_id: string;
  collection_name: string;
  slug: string | null;
  is_wishlist: boolean;
}

/** Other collections (shared, or yours) with the same album, owned or wished for. */
export async function fetchWhoHas(artist: string, album: string, excludeUserId: string): Promise<WhoHas[]> {
  const { data, error } = await db().rpc('who_has', { p_artist: artist, p_album: album, p_exclude_user: excludeUserId });
  if (error) throw error;
  return (data ?? []) as WhoHas[];
}

export interface SharedCollection {
  user_id: string;
  slug: string;
  collection_name: string;
  profile_image_url: string | null;
  albums: number;
  wishlist: number;
  covers: string[]; // up to 4, for the card mosaic
}

/**
 * Explore: everyone in your group, you included (just you without a group).
 * The database (RLS) only lets you read your own and your group's records.
 */
export async function fetchSharedCollections(): Promise<SharedCollection[]> {
  // One request (RPC shared_collections): profiles, counts and 4 covers each.
  const { data, error } = await db().rpc('shared_collections');
  if (error) throw error;
  type Row = Omit<SharedCollection, 'covers'> & { covers: string[] | null };
  sharedCache = ((data ?? []) as Row[]).map((r) => ({ ...r, covers: r.covers ?? [] }));
  return sharedCache;
}

export function cachedSharedCollections(): SharedCollection[] | null {
  return sharedCache;
}

export async function fetchUserProfile(): Promise<UserProfile | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  return fetchUserProfileById(user.id);
}

// Several places want the profile as a page loads (root layout, splash,
// Settings): share one request for 30 s instead of sending 2–3.
let profileCache: { userId: string; at: number; promise: Promise<UserProfile | null> } | null = null;

export function fetchUserProfileById(userId: string): Promise<UserProfile | null> {
  if (profileCache && profileCache.userId === userId && Date.now() - profileCache.at < 30_000) {
    return profileCache.promise;
  }
  const promise = (async () => {
    const { data, error } = await db()
      .from('user_profiles')
      .select('collection_name, profile_image_url')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    return data as UserProfile | null;
  })();
  profileCache = { userId, at: Date.now(), promise };
  promise.catch(() => { if (profileCache?.promise === promise) profileCache = null; });
  return promise;
}

export async function updateUserProfile(updates: Partial<UserProfile>): Promise<void> {
  const user = await getCurrentUser();
  if (!user) throw new Error('Not authenticated');

  profileCache = null;
  const { error } = await db()
    .from('user_profiles')
    .upsert({ user_id: user.id, ...updates, updated_at: new Date().toISOString() });
  profileCache = null;
  if (error) throw error;
}

export async function uploadProfileImage(uri: string): Promise<string> {
  const user = await getCurrentUser();
  if (!user) throw new Error('Not authenticated');

  const base64 = await readAsBase64(uri);

  // Decode base64 to ArrayBuffer
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    view[i] = binary.charCodeAt(i);
  }

  const path = `${user.id}/profile.jpg`;
  const { error } = await db()
    .storage
    .from('profile-images')
    .upload(path, buffer, { contentType: 'image/jpeg', upsert: true });
  if (error) throw error;

  const { data } = db().storage.from('profile-images').getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}

/**
 * Use the owner's own photo as an album cover. Cropped square and resized
 * (web), stored at album-covers/<user_id>/<record_id>.jpg — the same place
 * copied covers go, so it simply replaces the old cover. Background jobs never
 * touch it (they only copy covers still hosted elsewhere).
 */
export async function uploadAlbumCoverPhoto(recordId: string, uri: string): Promise<string> {
  const user = await getCurrentUser();
  if (!user) throw new Error('Not authenticated');
  const body = await prepareCoverPhoto(uri);
  const path = `${user.id}/${recordId}.jpg`;
  const { error } = await db()
    .storage
    .from('album-covers')
    .upload(path, body, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' });
  if (error) throw error;
  const { data } = db().storage.from('album-covers').getPublicUrl(path);
  const url = `${data.publicUrl}?v=${Date.now()}`;
  await updateRecord(recordId, { album_art_url: url });
  return url;
}

// ── Records ───────────────────────────────────────────────────────────────────

/**
 * Every column the Collection needs, WITHOUT tracklists: they were ~70% of a
 * big collection's data and the grid never shows them. The album page loads
 * its own with fetchSavedTracklist.
 */
const LIST_COLUMNS =
  'id, user_id, artist, album, genre, album_art_url, discogs_id, musicbrainz_id, year, label, is_wishlist, created_at, updated_at';

export async function fetchAllRecords(): Promise<VinylRecord[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const { data, error } = await db()
    .from('records')
    .select(LIST_COLUMNS)
    .eq('user_id', user.id)
    .order('artist', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function insertRecord(record: Omit<VinylRecord, 'id' | 'created_at' | 'updated_at'>): Promise<VinylRecord> {
  const user = await getCurrentUser();
  const { data, error } = await db()
    .from('records')
    .insert({ ...record, user_id: user?.id })
    .select()
    .single();

  if (error) throw error;
  return data;
}

// ── Fill in missing details (background job: edge function enrich-records) ──
// The job fills empty fields automatically for confident matches and leaves
// uncertain ones as suggestions in record_enrichment for the owner to review.

export interface EnrichmentSummary {
  filled: number;      // albums the job filled in automatically
  suggested: number;   // waiting for review
  noMatch: number;     // nothing found
  pending: number;     // still missing details and not yet checked
}

export interface DetailSuggestion {
  recordId: string;
  fields: Partial<Pick<VinylRecord, 'year' | 'label' | 'genre' | 'album_art_url' | 'discogs_id' | 'musicbrainz_id'>>;
  match: { artist: string; title: string; year?: number };
}

function missingDetails(r: VinylRecord): boolean {
  return !r.year || !r.label || !r.genre || !isUsableCoverUrl(r.album_art_url);
}

/** Progress for the current user's albums. `records` = the user's records (from the store). */
export async function fetchEnrichmentSummary(records: VinylRecord[]): Promise<EnrichmentSummary> {
  const { data, error } = await db().from('record_enrichment').select('record_id, status');
  if (error) throw error;
  const rows = (data ?? []) as { record_id: string; status: string }[];
  const mine = new Set(records.map((r) => r.id));
  const byStatus = (st: string[]) => rows.filter((r) => mine.has(r.record_id) && st.includes(r.status)).length;
  const checked = new Set(rows.filter((r) => r.status !== 'error').map((r) => r.record_id));
  return {
    filled: byStatus(['filled', 'accepted']),
    suggested: byStatus(['suggested']),
    noMatch: byStatus(['no_match', 'dismissed']),
    pending: records.filter((r) => missingDetails(r) && !checked.has(r.id)).length,
  };
}

export async function fetchDetailSuggestions(): Promise<DetailSuggestion[]> {
  const { data, error } = await db()
    .from('record_enrichment')
    .select('record_id, suggestion')
    .eq('status', 'suggested');
  if (error) throw error;
  return ((data ?? []) as { record_id: string; suggestion: { fields: DetailSuggestion['fields']; match: DetailSuggestion['match'] } }[])
    .filter((d) => d.suggestion?.fields)
    .map((d) => ({ recordId: d.record_id, fields: d.suggestion.fields, match: d.suggestion.match }));
}

/**
 * Apply a suggestion. Only fills fields that are still empty on the record
 * (the owner may have edited it since), then marks the suggestion accepted.
 * A suggested cover is copied into our storage via saveCover.
 */
export async function acceptDetailSuggestion(s: DetailSuggestion, current: VinylRecord): Promise<VinylRecord> {
  const updates: Partial<VinylRecord> = {};
  if (!current.year && s.fields.year) updates.year = s.fields.year;
  if (!current.label && s.fields.label) updates.label = s.fields.label;
  if (!current.genre && s.fields.genre) updates.genre = s.fields.genre;
  if (!current.discogs_id && s.fields.discogs_id) updates.discogs_id = s.fields.discogs_id;
  if (!current.musicbrainz_id && s.fields.musicbrainz_id) updates.musicbrainz_id = s.fields.musicbrainz_id;
  let updated = Object.keys(updates).length ? await updateRecord(current.id, updates) : current;
  if (!isUsableCoverUrl(current.album_art_url) && s.fields.album_art_url) {
    const url = await saveCover(current.id, s.fields.album_art_url);
    if (url) updated = { ...updated, album_art_url: url };
  }
  const { error } = await db().from('record_enrichment').update({ status: 'accepted' }).eq('record_id', current.id);
  if (error) throw error;
  return updated;
}

export async function dismissDetailSuggestion(recordId: string): Promise<void> {
  const { error } = await db().from('record_enrichment').update({ status: 'dismissed' }).eq('record_id', recordId);
  if (error) throw error;
}

// ── Album covers ────────────────────────────────────────────────────────────
// Covers are copied into our own Storage bucket ("album-covers") by the
// cache-cover edge function, so the app doesn't depend on Discogs' image
// servers. The browser can't do the copy itself: i.discogs.com sends no CORS
// headers.

/** A real image link (CSV imports sometimes left junk like "#NAME?"). */
export function isUsableCoverUrl(url?: string | null): url is string {
  return !!url && /^https:\/\//i.test(url);
}

/**
 * Copy a cover into our storage and point the record at it. Returns the URL the
 * record now uses. If copying fails, falls back to saving the source URL
 * directly (the old behaviour), so the album still gets its art.
 */
export async function saveCover(recordId: string, sourceUrl?: string): Promise<string | null> {
  try {
    const { data, error } = await db().functions.invoke('cache-cover', {
      body: sourceUrl ? { record_id: recordId, source_url: sourceUrl } : { record_id: recordId },
    });
    if (error) throw error;
    if (data?.url) return data.url as string;
    throw new Error('No URL returned');
  } catch {
    if (!sourceUrl) return null;
    await updateRecord(recordId, { album_art_url: sourceUrl });
    return sourceUrl;
  }
}

export async function updateRecord(id: string, updates: Partial<VinylRecord>): Promise<VinylRecord> {
  const { data, error } = await db()
    .from('records')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function moveToCollection(id: string): Promise<VinylRecord> {
  return updateRecord(id, { is_wishlist: false });
}

/**
 * "I bought it" for a wish-list album. If you already have it in your
 * collection, the database's no-duplicates rule (artist + album + list)
 * refuses the move, so the wish-list copy is just removed instead.
 * Returns 'moved' (undo with updateRecord(id, { is_wishlist: true })) or
 * 'removed' (it was a duplicate; nothing to undo).
 */
export async function markWishlistBought(id: string): Promise<'moved' | 'removed'> {
  try {
    await moveToCollection(id);
    return 'moved';
  } catch (e) {
    if ((e as { code?: string } | null)?.code !== '23505') throw e;
    await deleteRecord(id);
    return 'removed';
  }
}

export async function deleteRecord(id: string): Promise<void> {
  const { error } = await db()
    .from('records')
    .delete()
    .eq('id', id);

  if (error) throw error;
}

export async function deleteAllUserRecords(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) throw new Error('Not authenticated');
  const { error } = await db()
    .from('records')
    .delete()
    .eq('user_id', user.id);
  if (error) throw error;
}

function toErrorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object' && 'message' in e) return String((e as any).message);
  return JSON.stringify(e);
}

export async function upsertRecords(records: Omit<VinylRecord, 'id' | 'created_at' | 'updated_at'>[]): Promise<number> {
  const user = await getCurrentUser();
  const userId = user?.id;

  const CHUNK_SIZE = 50;
  let totalInserted = 0;

  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE).map((r) => ({ ...r, user_id: userId }));
    const { data, error } = await db()
      .from('records')
      .insert(chunk)
      .select('id');

    if (!error) {
      totalInserted += data?.length ?? 0;
      continue;
    }

    // 23505 = unique_violation — chunk had duplicates, retry one-by-one
    if (error.code?.includes('23505')) {
      for (const row of chunk) {
        const { data: single, error: singleError } = await db()
          .from('records')
          .insert(row)
          .select('id')
          .single();
        if (!singleError) totalInserted += 1;
        else if (!singleError.code?.includes('23505')) {
          throw new Error(toErrorMessage(singleError));
        }
      }
    } else {
      throw new Error(toErrorMessage(error));
    }
  }

  return totalInserted;
}

// ── Admin tools (site owner only) ────────────────────────────────────────────
// The database decides who's an admin (table app_admins) and requires an
// authenticator-app code entered within the last hour (supabase/schema.sql, "Admin tools").
// Signing in with just the password never gives admin access.

export type AdminStatus = { admin: boolean; unlocked_until?: string | null };

export class AdminLockedError extends Error {
  constructor() { super('Enter the code from your authenticator app.'); this.name = 'AdminLockedError'; }
}

/** Is this account an admin, and is the admin area unlocked right now? */
export async function fetchAdminStatus(): Promise<AdminStatus> {
  const { data, error } = await db().rpc('admin_status');
  if (error) throw error;
  return (data ?? { admin: false }) as AdminStatus;
}

/** Call an admin_* database function. Throws AdminLockedError when the code has expired. */
export async function adminRpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db().rpc(fn, args);
  if (error) {
    if (/admin-locked/.test(error.message ?? '')) throw new AdminLockedError();
    throw error;
  }
  return data as T;
}

export type AdminAction =
  | 'delete_user' | 'block' | 'unblock' | 'confirm_email'
  | 'resend_confirmation' | 'send_password_reset' | 'change_email';

/** Account-level actions (edge function `admin`). */
export async function adminAccountAction(action: AdminAction, userId: string, email?: string): Promise<void> {
  const { error } = await db().functions.invoke('admin', { method: 'POST', body: { action, user_id: userId, email } });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    const msg: string = body?.error ?? error.message ?? 'That didn’t work.';
    if (/admin-locked/.test(msg)) throw new AdminLockedError();
    throw new Error(msg);
  }
}

/** The verified authenticator for this account, if any. */
export async function fetchTotpFactor(): Promise<{ id: string } | null> {
  const { data, error } = await db().auth.mfa.listFactors();
  if (error) throw error;
  const f = (data?.totp ?? [])[0];
  return f ? { id: f.id } : null;
}

/**
 * Start setting up an authenticator app. Removes half-finished attempts
 * first (an unconfirmed one blocks a new one with the same name).
 */
export async function enrollTotp(): Promise<{ id: string; qrCode: string; secret: string; uri: string }> {
  const { data: list } = await db().auth.mfa.listFactors();
  for (const f of (list?.all ?? []) as { id: string; status: string; factor_type: string }[]) {
    if (f.factor_type === 'totp' && f.status !== 'verified') await db().auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await db().auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Vinyly admin' });
  if (error) throw error;
  // Supabase gives raw SVG markup (supabase-js may prefix "data:image/svg+xml;utf-8,"):
  // encode it so an <Image> can show it.
  const raw: string = data.totp.qr_code ?? '';
  const svg = raw.slice(Math.max(0, raw.indexOf('<svg')));
  const qrCode = svg.startsWith('<svg') ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : raw;
  return { id: data.id, qrCode, secret: data.totp.secret, uri: data.totp.uri };
}

/** Check a 6-digit code; on success this session is unlocked for admin for an hour. */
export async function verifyTotp(factorId: string, code: string): Promise<void> {
  const { error } = await db().auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') });
  if (error) {
    if (/ip address/i.test(error.message ?? '')) {
      throw new Error('Your connection changed while checking the code. Please try again.');
    }
    throw new Error(/invalid|expired/i.test(error.message ?? '') ? 'That code didn’t work. Check your app and try the newest code.' : error.message);
  }
}
