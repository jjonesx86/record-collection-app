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
import { deleteAccount } from '../_shared/accounts.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const admin = adminClient();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user }, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !user) return json({ error: 'Not signed in' }, 401);

  try {
    const files = await deleteAccount(admin, user.id);
    return json({ deleted: true, files });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
