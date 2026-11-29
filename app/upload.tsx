import { Redirect } from 'expo-router';

/** Old address of the Settings tab (the screen lives in app/(tabs)/ so it always has the tab bar). */
export default function OldSettings() {
  return <Redirect href="/account" />;
}
