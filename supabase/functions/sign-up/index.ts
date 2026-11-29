// sign-up: create an account, behind a Cloudflare Turnstile check (Dec 2026).
//
// Supabase's own captcha setting covers sign-in too (all or nothing), which
// blocked automated tests. So captcha is OFF in Supabase and sign-up goes
// through here instead:
//   1. verify the Turnstile token with Cloudflare (secret: function secret
//      TURNSTILE_SECRET_KEY, entered by the owner in the dashboard),
//   2. store a one-time ticket in public.signup_tickets,
//   3. call Supabase's normal sign-up with the ticket in the user metadata,
//      so the confirmation email, redirect and rate limits work as before.
// The Auth hook "Before User Created" (public.hook_require_signup_ticket)
// refuses any new user without a valid ticket, so bots can't skip this
// function by calling /auth/v1/signup directly.
//
// POST { email, password, captchaToken, redirectTo }   (no JWT: signed out)
// → Supabase's sign-up response (user, or a session when no confirmation is
//   needed), or { error } with Supabase's status.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

function clientIp(req: Request): string | null {
  return req.headers.get('cf-connecting-ip')
    ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim()
    ?? null;
}

async function captchaOk(token: string, ip: string | null): Promise<boolean> {
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY');
  if (!secret) throw new Error('TURNSTILE_SECRET_KEY is not set');
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const data = await r.json().catch(() => ({}));
  return data?.success === true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const { email, password, captchaToken, redirectTo } = await req.json().catch(() => ({}));
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim()) {
      return json({ error: 'Email and password are required.' }, 400);
    }
    const ip = clientIp(req);
    if (typeof captchaToken !== 'string' || !captchaToken || !(await captchaOk(captchaToken, ip))) {
      return json({ error: 'captcha verification failed' }, 400);
    }

    const ticket = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll('-', '');
    const { error: tErr } = await admin.from('signup_tickets').insert({ ticket, email: email.trim().toLowerCase() });
    if (tErr) throw new Error(`ticket: ${tErr.message}`);

    const url = new URL(`${SUPABASE_URL}/auth/v1/signup`);
    if (typeof redirectTo === 'string' && redirectTo) url.searchParams.set('redirect_to', redirectTo);
    const headers: Record<string, string> = { apikey: ANON_KEY, 'Content-Type': 'application/json' };
    if (ip) headers['X-Forwarded-For'] = ip; // so Supabase's per-address sign-up limits see the visitor
    const r = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: email.trim(), password, data: { signup_ticket: ticket } }),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) {
      await admin.from('signup_tickets').delete().eq('ticket', ticket);
      return json({ error: body?.msg ?? body?.message ?? body?.error_description ?? 'Sign up failed.', code: body?.error_code ?? body?.code }, r.status);
    }
    return json(body);
  } catch (e) {
    console.error(e);
    return json({ error: 'Sign up is not available right now. Please try again later.' }, 500);
  }
});
