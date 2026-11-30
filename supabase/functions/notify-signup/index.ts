// notify-signup: emails the site owner (everyone in app_admins) about new accounts.
//
// Called by the database, never by the app:
//   - trigger notify_new_signup (auth.users insert) → POST { user_id }
//   - pg_cron job signup-digest (daily)               → POST { digest: true }
// Auth: header x-sync-secret (same Vault secret as the other jobs); verify_jwt off.
//
// Flood guard: at most MAX_PER_DAY single emails per day (UTC). Sign-ups
// beyond that wait in public.signup_notices for the daily digest, so a bot
// creating hundreds of accounts sends one summary, not hundreds of emails.
// Sends through Resend's API (function secret RESEND_API_KEY, entered by the
// owner in Supabase → Edge Functions → Secrets). Without a key it does
// nothing and the sign-ups wait for the digest.
import { adminClient } from '../_shared/covers.ts';

const MAX_PER_DAY = 10;
const FROM = 'Vinyly <no-reply@vinyly.ai>';
const SITE = 'https://vinyly.ai';
const admin = adminClient();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'short' }) + ' Pacific';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

async function adminEmails(): Promise<string[]> {
  const { data } = await admin.from('app_admins').select('user_id');
  const out: string[] = [];
  for (const row of data ?? []) {
    const { data: u } = await admin.auth.admin.getUserById(row.user_id);
    if (u?.user?.email) out.push(u.user.email);
  }
  return out;
}

async function send(subject: string, text: string, html: string): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY');
  const to = await adminEmails();
  if (!key || !to.length) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to, subject, text, html }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return true;
}

function page(body: string): string {
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#1a1a2e">${body}` +
    `<p style="color:#888;font-size:12px;margin-top:24px">Sent by Vinyly to the site admin. At most ${MAX_PER_DAY} of these a day; more sign-ups arrive in one daily summary.</p></div>`;
}

Deno.serve(async (req) => {
  const candidate = req.headers.get('x-sync-secret') ?? '';
  const { data: ok } = candidate ? await admin.rpc('cover_sync_secret_matches', { candidate }) : { data: false };
  if (!ok) return json({ error: 'Forbidden' }, 403);
  const body = await req.json().catch(() => ({}));
  const { count: total } = await admin.from('user_profiles').select('user_id', { count: 'exact', head: true });

  try {
    if (body?.digest) {
      const { data: waiting } = await admin.from('signup_notices').select('user_id, email, created_at')
        .is('emailed_at', null).order('created_at');
      if (!waiting?.length) return json({ sent: 0 });
      const lines = waiting.map((w) => `${w.email} — ${when(w.created_at)}`);
      const sent = await send(
        `Vinyly: ${waiting.length} new account${waiting.length === 1 ? '' : 's'} not emailed yet`,
        `${lines.join('\n')}\n\nAccounts in total: ${total ?? '?'}\nAdmin tools: ${SITE}/admin`,
        page(`<p><b>${waiting.length} new account${waiting.length === 1 ? '' : 's'}</b> since the last emails:</p><ul>` +
          waiting.map((w) => `<li><a href="${SITE}/admin/user?id=${w.user_id}">${esc(w.email)}</a> — ${esc(when(w.created_at))}</li>`).join('') +
          `</ul><p>Accounts in total: ${total ?? '?'}. <a href="${SITE}/admin">Admin tools</a></p>`),
      );
      if (sent) {
        await admin.from('signup_notices').update({ emailed_at: new Date().toISOString(), how: 'digest' })
          .in('user_id', waiting.map((w) => w.user_id));
      }
      return json({ sent: sent ? waiting.length : 0 });
    }

    const userId = typeof body?.user_id === 'string' ? body.user_id : '';
    const { data: notice } = await admin.from('signup_notices').select('user_id, email, created_at, emailed_at')
      .eq('user_id', userId).maybeSingle();
    if (!notice || notice.emailed_at) return json({ sent: 0 });
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const { count: sentToday } = await admin.from('signup_notices').select('user_id', { count: 'exact', head: true })
      .eq('how', 'single').gte('emailed_at', today.toISOString());
    if ((sentToday ?? 0) >= MAX_PER_DAY) return json({ sent: 0, held_for_digest: true });

    const sent = await send(
      `New Vinyly account: ${notice.email}`,
      `${notice.email} created an account on ${when(notice.created_at)}.\nThey still need to confirm their email.\n\nTheir admin page: ${SITE}/admin/user?id=${notice.user_id}\nAccounts in total: ${total ?? '?'}`,
      page(`<p><b>${esc(notice.email)}</b> created an account on ${esc(when(notice.created_at))}.</p>` +
        `<p>They still need to confirm their email (unconfirmed after 2 days usually means spam).</p>` +
        `<p><a href="${SITE}/admin/user?id=${notice.user_id}">Open their admin page</a> · Accounts in total: ${total ?? '?'}</p>`),
    );
    if (sent) await admin.from('signup_notices').update({ emailed_at: new Date().toISOString(), how: 'single' }).eq('user_id', userId);
    return json({ sent: sent ? 1 : 0, ...(sent ? {} : { reason: 'no RESEND_API_KEY or no admin email' }) });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
