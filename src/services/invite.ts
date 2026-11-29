/**
 * Group invites (Nov 2026). An invite link is vinyly.ai/join?code=ABCDEFGH23.
 * Someone who opens it signed out is sent to sign in or sign up; the code is
 * kept in localStorage meanwhile, so after signing in they land back on the
 * join page instead of their collection.
 */
const PENDING_KEY = 'vinyly-pending-invite';

/** The invite code in a pasted link or code ("…/join?code=X", "X"), or null. */
export function inviteCodeFrom(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const fromLink = /[?&]code=([A-Za-z0-9]+)/.exec(t)?.[1];
  const code = (fromLink ?? t).toUpperCase();
  return /^[A-Z0-9]{6,20}$/.test(code) ? code : null;
}

export function setPendingInvite(code: string) {
  try { window.localStorage.setItem(PENDING_KEY, code); } catch { /* private mode */ }
}

export function getPendingInvite(): string | null {
  try { return typeof window !== 'undefined' ? window.localStorage.getItem(PENDING_KEY) : null; } catch { return null; }
}

export function clearPendingInvite() {
  try { window.localStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
}

/**
 * Right after creating an account: the invite they came from, else their
 * (empty) Collection, to start adding records. Creating a group and inviting
 * people comes later, from Explore or Settings (owner's choice, Nov 29 2026).
 */
export function afterSignUpPath(): string {
  return afterSignInPath();
}

/** Where to go right after signing in: a pending invite, else your collection. */
export function afterSignInPath(): string {
  const code = getPendingInvite();
  return code ? `/join?code=${encodeURIComponent(code)}` : '/home';
}
