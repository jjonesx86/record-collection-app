import { TouchableOpacity } from 'react-native';
import { Href, router, Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { colors, headerOptions, webHover } from '../../src/theme';

const TAB_BAR_BG = colors.bgDeep;
const ACTIVE = colors.accent;
const INACTIVE = colors.textMuted;

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarStyle: {
          backgroundColor: TAB_BAR_BG,
          borderTopColor: colors.border,
        },
        ...headerOptions,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: ACTIVE,
        tabBarInactiveTintColor: INACTIVE,
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '500',
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          headerShown: false,
          tabBarLabel: 'Collection',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="disc-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="add"
        options={{
          title: 'Add Album',
          headerShown: false, // the Add stack has its own header (no double header)
          tabBarLabel: 'Add',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="add-circle-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="shopping"
        options={{
          // Store mode: everyone's wish lists, sorted like the bins.
          title: 'Shopping List',
          tabBarLabel: 'Shop',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="storefront-outline" size={size} color={color} />
          ),
          headerRight: () => (
            <TouchableOpacity
              onPress={() => router.push({ pathname: '/add/scan', params: { from: '/shopping' } } as unknown as Href)}
              style={{ paddingHorizontal: 14, paddingVertical: 6, ...webHover }}
              accessibilityRole="button"
              accessibilityLabel="Scan a barcode"
            >
              <Ionicons name="barcode-outline" size={24} color={colors.accent} />
            </TouchableOpacity>
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: 'Explore Collections',
          tabBarLabel: 'Explore',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="people-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Settings',
          tabBarLabel: 'Settings',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
