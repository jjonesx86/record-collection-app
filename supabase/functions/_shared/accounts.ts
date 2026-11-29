// Shared by delete-account (a user deleting themselves) and admin (the site
// owner deleting someone): the same clean-up either way.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const BUCKETS = ['album-covers', 'profile-images'];

/** Every file under <bucket>/<folder>/ (Storage lists one folder level, 100 at a time). */
async function listAll(admin: SupabaseClient, bucket: string, folder: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 100, offset });
    if (error) throw new Error(`list ${bucket}: ${error.message}`);
    for (const f of data ?? []) {
      // Folders come back without an id; files have one.
      if (f.id) out.push(`${folder}/${f.name}`);
      else out.push(...await listAll(admin, bucket, `${folder}/${f.name}`));
    }
    if (!data || data.length < 100) return out;
  }
}

/**
 * Permanently delete an account:
 * 1. leave their group (ownership passes to the longest-standing member; the
 *    last one out deletes the group) — RPC leave_group_for,
 * 2. delete their files in album-covers/<user>/ and profile-images/<user>/,
 * 3. delete the auth user; the database cascades records (and their
 *    enrichment / sync rows), user_profiles and group_members.
 * Returns how many files were removed. `admin` must use the service role.
 */
export async function deleteAccount(admin: SupabaseClient, userId: string): Promise<number> {
  const { error: leaveError } = await admin.rpc('leave_group_for', { p_user: userId });
  if (leaveError) throw new Error(`leave group: ${leaveError.message}`);

  let files = 0;
  for (const bucket of BUCKETS) {
    const paths = await listAll(admin, bucket, userId);
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) throw new Error(`remove ${bucket}: ${error.message}`);
    }
    files += paths.length;
  }

  const { error: delError } = await admin.auth.admin.deleteUser(userId);
  if (delError) throw new Error(`delete user: ${delError.message}`);
  return files;
}
