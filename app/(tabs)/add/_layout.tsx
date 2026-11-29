import { Stack } from 'expo-router';
import { headerOptions } from '../../../src/theme';
import { backTo } from '../../../src/components/HeaderBack';

export default function AddLayout() {
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="index" options={{ title: 'Add Album' }} />
      <Stack.Screen name="manual" options={{ title: 'Add Manually', ...backTo('/add') }} />
      <Stack.Screen name="scan" options={{ title: 'Scan Barcode', ...backTo('/add') }} />
    </Stack>
  );
}
