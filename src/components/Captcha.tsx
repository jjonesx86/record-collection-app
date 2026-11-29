import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Cloudflare Turnstile captcha for sign in, sign up and password reset
 * (bot protection for open sign-up). Off until EXPO_PUBLIC_TURNSTILE_SITE_KEY
 * is set (in .env.example — the site key is public); then Supabase checks the
 * token, once its Auth → Attack Protection → captcha is switched on with the
 * matching secret key.
 *
 * ORDER MATTERS: ship the site key first, then switch captcha on in
 * Supabase. The other way round, every sign-in fails until the app catches up.
 *
 * Tokens are single-use: change `resetKey` after each attempt to get a new one.
 * Usually invisible ("Managed" widgets only ask a question when unsure).
 */
export const CAPTCHA_SITE_KEY = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY ?? '';
export const captchaEnabled = !!CAPTCHA_SITE_KEY;

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window { turnstile?: Turnstile }
}

let scriptLoading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!scriptLoading) {
    scriptLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { scriptLoading = null; reject(new Error('captcha script')); };
      document.head.appendChild(s);
    });
  }
  return scriptLoading;
}

export function Captcha({ onToken, resetKey = 0 }: {
  /** The token when solved; null when it expires or fails (submit stays disabled). */
  onToken: (token: string | null) => void;
  /** Change after each sign-in attempt: a token can be used once. */
  resetKey?: number;
}) {
  const holder = useRef<View>(null);
  const widget = useRef<string | null>(null);
  const cb = useRef(onToken);
  cb.current = onToken;

  useEffect(() => {
    if (!captchaEnabled) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        const el = holder.current as unknown as HTMLElement | null;
        if (cancelled || !el || !window.turnstile) return;
        widget.current = window.turnstile.render(el, {
          sitekey: CAPTCHA_SITE_KEY,
          theme: 'dark',
          callback: (t: string) => cb.current(t),
          'expired-callback': () => cb.current(null),
          'error-callback': () => cb.current(null),
        });
      })
      .catch(() => cb.current(null));
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, []);

  useEffect(() => {
    if (!captchaEnabled || !resetKey || !widget.current || !window.turnstile) return;
    cb.current(null);
    window.turnstile.reset(widget.current);
  }, [resetKey]);

  if (!captchaEnabled) return null;
  return <View ref={holder} style={styles.box} />;
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', minHeight: 65, marginVertical: 4 },
});
