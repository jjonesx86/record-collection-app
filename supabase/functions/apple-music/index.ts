// apple-music: the Apple Music page for an album, for the "Listen:" row.
//
// Apple Music's web search link (music.apple.com/us/search?term=…) opens the
// Music app on iPhones but drops the search (owner, Nov 30 2026), so we link
// to the album itself: looked up with the free, keyless iTunes Search API and
// remembered in public.apple_music_links (no match = null, re-tried after 7
// days). Open to signed-out visitors too (public pages), so verify_jwt is off.
//
// POST { artist, album }  →  { url: "https://music.apple.com/us/album/…" | null }
// POST { artist, album, cover: true }  →  { url, art: 1000 px cover | null }
//   (cover only for a sure match: same artist, same title; see _shared/apple.ts)
// (the artist's page when Apple has the artist but not that album; null for
// "Various" and unknown artists — the app then keeps its search link).
//
// Abuse guards (it's public): at most 30 calls a minute per visitor (a hash
// of their IP, RPC apple_lookup_allowed; over → 429, the app keeps its
// search link); artist/album ≤ 300 characters; cover lookups (which always
// ask Apple) only for signed-in users.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { findAppleAlbum, norm } from '../_shared/apple.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const { artist, album, debug, cover } = await req.json().catch(() => ({}));
  if (typeof artist !== 'string' || typeof album !== 'string' || !artist.trim() || !album.trim()) {
    return json({ error: 'artist and album are required' }, 400);
  }
  if (artist.length > 300 || album.length > 300) return json({ error: 'artist and album must be 300 characters or less' }, 400);

  // Per-visitor limit: store a hash of the IP, never the address itself.
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  const visitor = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`apple-music:${ip}`))))
    .slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
  const { data: allowed, error: limitError } = await admin.rpc('apple_lookup_allowed', { p_visitor: visitor });
  if (!limitError && allowed === false) return json({ url: null, error: 'Too many lookups. Please try again in a minute.' }, 429);

  // Cover lookups always ask Apple (no cache): signed-in users only.
  if (cover) {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: who } = token ? await admin.auth.getUser(token) : { data: null };
    if (!who?.user) return json({ error: 'Sign in to look up covers.' }, 401);
  }

  const key = `${norm(artist)}|${norm(album)}`.slice(0, 300);

  // { cover: true }: the app's last-resort cover lookup (Discogs and
  // MusicBrainz found none) — always asks Apple, returns { url, art }.
  if (!cover) {
    const { data: cached } = await admin.from('apple_music_links').select('url, checked_at').eq('key', key).maybeSingle();
    if (!debug && cached && (cached.url || Date.now() - new Date(cached.checked_at).getTime() < 7 * 864e5)) {
      return json({ url: cached.url });
    }
  }

  try {
    const { url, art } = await findAppleAlbum(artist, album);
    if (debug) return json({ url, art });
    await admin.from('apple_music_links').upsert({ key, url, checked_at: new Date().toISOString() });
    return json(cover ? { url, art } : { url });
  } catch (e) {
    return json({ url: null, error: e instanceof Error ? e.message : String(e) });
  }
});
