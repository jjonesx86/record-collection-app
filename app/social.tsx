import { Redirect } from 'expo-router';

/** Old address of the Explore tab (the screen lives in app/(tabs)/ so it always has the tab bar). */
export default function OldExplore() {
  return <Redirect href="/explore" />;
}
