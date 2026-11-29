import { Share } from 'react-native';

/** Native (not used on the web-only site): hand the text to the share sheet. */
export function downloadTextFile(fileName: string, text: string): void {
  Share.share({ title: fileName, message: text });
}
