import { Alert, Platform } from 'react-native';

/**
 * A simple message to the user that works on web too. React Native Web's
 * Alert.alert does nothing at all, so messages like "Saved" or "Passwords
 * do not match" were silently dropped on vinyly.ai.
 */
export function notify(title: string, message?: string): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}

/** A yes/no question that works on web too (Alert buttons do nothing there). */
export function confirmThen(title: string, message: string, okLabel: string, onOk: () => void): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) onOk();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: okLabel, onPress: onOk },
  ]);
}
