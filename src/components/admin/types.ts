/** Shapes returned by the admin_* database functions (supabase/schema.sql, "Admin tools"). */

export type AdminUser = {
  id: string; email: string; created_at: string; last_sign_in_at: string | null;
  email_confirmed_at: string | null; banned_until: string | null;
  collection_name: string | null; url_slug: string | null; profile_image_url?: string | null;
  group_id: string | null; group_name: string | null; group_owner: boolean | null;
  albums?: number; wishlist?: number; is_admin: boolean;
};

export type AdminRecord = {
  id: string; artist: string; album: string; year: number | null; label: string | null; genre: string | null;
  is_wishlist: boolean; album_art_url: string | null; created_at: string;
};

export type AdminUserDetail = {
  user: AdminUser | null;
  records: AdminRecord[];
  log: { at: string; action: string; details: Record<string, unknown> }[];
};

export type AdminGroup = {
  id: string; name: string; owner_id: string; invite_code: string; created_at: string;
  members: { user_id: string; email: string; collection_name: string | null; joined_at: string }[];
};

export type AdminOverview = {
  users: number; confirmed: number; unconfirmed: number; unconfirmed_old: number; blocked: number;
  signups_7d: number; signups_30d: number; active_7d: number; groups: number; no_group: number;
  albums: number; wishlist: number; public_links: number;
  /** Near a limit (80%, or half the hourly one) or a sign-up spike; [] = all fine. */
  alerts: { kind: 'user' | 'group' | 'signups'; id: string | null; text: string }[];
  signups_by_week: { week: string; n: number }[];
};

export type AdminJobs = {
  covers_pending: number; cover_failures: number; enrichment: Record<string, number>;
  tracklists_pending: number; tracklists_given_up: number; thumbs_todo: number; thumb_failures: number;
  runs: { job: string; schedule: string; active: boolean; last_status: string | null; last_start: string | null;
    last_message: string | null; failed_24h: number }[];
};

export type AdminLogEntry = {
  id: number; at: string; action: string; details: Record<string, unknown>;
  admin_email: string | null; target_user: string | null; target_email: string | null;
  target_group: string | null; group_name: string | null;
};
