/**
 * Messages and yes/no questions. React Native Web's Alert.alert does nothing
 * at all, so use these instead (they use the browser's own dialogs).
 */
export function notify(title: string, message?: string): void {
  if (typeof window !== 'undefined') window.alert(message ? `${title}\n\n${message}` : title);
}

/** A yes/no question; runs onOk if the user confirms. */
export function confirmThen(title: string, message: string, _okLabel: string, onOk: () => void): void {
  if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) onOk();
}

/**
 * A readable message from anything thrown. Supabase errors are plain objects
 * with a `message`, not Error instances, so `e instanceof Error` lost them.
 */
export function errorMessage(e: unknown, fallback: string): string {
  const m = (e as { message?: unknown } | null)?.message;
  if (typeof m !== 'string' || !m) return fallback;
  // The database's length limits (artist/album 300, names 60): say it plainly.
  if (/violates check constraint "(records_text_lengths|user_profiles_text_lengths|groups_name_length)"/.test(m)) {
    return 'That’s too long. Please shorten it and try again.';
  }
  return m;
}
