// admin: account-level actions for the site owner's admin tools (/admin).
// Everything else (lists, groups, public links, albums) is database functions
// (supabase/schema.sql, "Admin tools"); these need Supabase's auth admin API instead.
//
// POST { action, user_id, email? }   Authorization: Bearer <user JWT> (verify_jwt on)
// The caller must pass require_admin() (in app_admins AND entered an
// authenticator code within the last hour): checked by calling RPC
// admin_whoami with the caller's own token. Admins can't be deleted or
// blocked here (no locking yourself out). Every action goes to admin_log.
//
// actions: delete_user, block, unblock, confirm_email, resend_confirmation,
//          send_password_reset, change_email
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { adminClient } from '../_shared/covers.ts';
import { deleteAccount } from '../_shared/accounts.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const SITE = 'https://vinyly.ai';
const admin = adminClient();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // Who's asking? The database decides, from the caller's own token.
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: adminId, error: whoError } = await caller.rpc('admin_whoami');
  if (whoError || !adminId) return json({ error: whoError?.message ?? 'Admins only.' }, 403);

  const { action, user_id: userId, email } = await req.json().catch(() => ({}));
  if (typeof action !== 'string' || typeof userId !== 'string') return json({ error: 'action and user_id are required' }, 400);

  const { data: target, error: getError } = await admin.auth.admin.getUserById(userId);
  if (getError || !target?.user) return json({ error: 'No such user.' }, 404);
  const { data: isAdmin } = await admin.from('app_admins').select('user_id').eq('user_id', userId).maybeSingle();

  const log = (details: Record<string, unknown> = {}) =>
    admin.from('admin_log').insert({ admin_id: adminId, action: action.replaceAll('_', ' '), target_user: userId, details: { email: target.user.email, ...details } });

  try {
    switch (action) {
      case 'delete_user': {
        if (isAdmin) return json({ error: "Admins can't be deleted here." }, 400);
        const files = await deleteAccount(admin, userId);
        // target_user would point at a deleted user: keep the email in details.
        await admin.from('admin_log').insert({ admin_id: adminId, action: 'delete user', details: { email: target.user.email, files } });
        return json({ ok: true, files });
      }
      case 'block':
      case 'unblock': {
        if (isAdmin && action === 'block') return json({ error: "Admins can't be blocked." }, 400);
        const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: action === 'block' ? '876000h' : 'none' });
        if (error) throw error;
        await log();
        return json({ ok: true });
      }
      case 'confirm_email': {
        const { error } = await admin.auth.admin.updateUserById(userId, { email_confirm: true });
        if (error) throw error;
        await log();
        return json({ ok: true });
      }
      case 'resend_confirmation': {
        if (target.user.email_confirmed_at) return json({ error: 'Their email is already confirmed.' }, 400);
        const { error } = await admin.auth.resend({ type: 'signup', email: target.user.email!, options: { emailRedirectTo: `${SITE}/home` } });
        if (error) throw error;
        await log();
        return json({ ok: true });
      }
      case 'send_password_reset': {
        const { error } = await admin.auth.resetPasswordForEmail(target.user.email!, { redirectTo: `${SITE}/auth/reset` });
        if (error) throw error;
        await log();
        return json({ ok: true });
      }
      case 'change_email': {
        const next = typeof email === 'string' ? email.trim().toLowerCase() : '';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) return json({ error: 'Enter a valid email address.' }, 400);
        const { error } = await admin.auth.admin.updateUserById(userId, { email: next, email_confirm: true });
        if (error) throw error;
        await log({ from: target.user.email, to: next });
        return json({ ok: true });
      }
      default:
        return json({ error: `Unknown action: ${action}` }, 400);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : (e as { message?: string })?.message ?? String(e);
    return json({ error: msg }, 500);
  }
});
