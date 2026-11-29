// delete-account: permanently deletes the signed-in user's account and
// everything in it (Settings → Danger Zone → Delete my account).
//
// POST (no body)   Authorization: Bearer <user JWT>   (verify_jwt is on)
// 1. Leaves their group (ownership passes to the longest-standing member; the
//    last one out deletes the group) — RPC leave_group_for.
// 2. Deletes their files in Storage: album-covers/<user>/… and
//    profile-images/<user>/… (photos, covers and their thumbnails).
// 3. Deletes the auth user. The database cascades the rest: records (and
//    their enrichment / sync rows), user_profiles, group_members.
// Returns { deleted: true, files: <number> }.
import { adminClient } from '../_shared/covers.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const admin = adminClient();
const BUCKETS = ['album-covers', 'profile-images'];

/** Every file under <bucket>/<folder>/ (Storage lists one folder level, 100 at a time). */
async function listAll(bucket: string, folder: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 100, offset });
    if (error) throw new Error(`list ${bucket}: ${error.message}`);
    for (const f of data ?? []) {
      // Folders come back without an id; files have one.
      if (f.id) out.push(`${folder}/${f.name}`);
      else out.push(...await listAll(bucket, `${folder}/${f.name}`));
    }
    if (!data || data.length < 100) return out;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user }, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !user) return json({ error: 'Not signed in' }, 401);

  try {
    const { error: leaveError } = await admin.rpc('leave_group_for', { p_user: user.id });
    if (leaveError) throw new Error(`leave group: ${leaveError.message}`);

    let files = 0;
    for (const bucket of BUCKETS) {
      const paths = await listAll(bucket, user.id);
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
        if (error) throw new Error(`remove ${bucket}: ${error.message}`);
      }
      files += paths.length;
    }

    const { error: delError } = await admin.auth.admin.deleteUser(user.id);
    if (delError) throw new Error(`delete user: ${delError.message}`);
    return json({ deleted: true, files });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
