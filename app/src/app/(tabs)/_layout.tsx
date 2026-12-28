import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Platform, Text, type ColorValue } from 'react-native';

import { Brand } from '@/constants/brand';
import { useCartCount } from '@/lib/cart';
import { t } from '@/lib/i18n';

type IconName = ComponentProps<typeof Ionicons>['name'];

function icon(active: IconName, inactive: IconName) {
  return function TabIcon({ focused, color, size }: { focused: boolean; color: unknown; size: number }) {
    return <Ionicons name={focused ? active : inactive} size={size} color={color as string} />;
  };
}

// Long words shrink a little to fit the tab instead of ending in "…".
// iPhone: the tab bar keeps its height at the largest text sizes, so the label stops growing before it is cut off.
function TabLabel({ color, children }: { color: ColorValue; children: string }) {
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      maxFontSizeMultiplier={Platform.OS === 'ios' ? 1.3 : undefined}
      style={{ color, fontSize: 11, fontWeight: '600', marginHorizontal: 2 }}
    >
      {children}
    </Text>
  );
}

export default function TabsLayout() {
  const cartCount = useCartCount();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Brand.pink,
        tabBarInactiveTintColor: Brand.muted,
        tabBarLabel: TabLabel,
        tabBarBadgeStyle: { backgroundColor: Brand.pink, color: Brand.white, fontSize: 10, fontWeight: '700' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.home'), tabBarIcon: icon('home', 'home-outline') }} />
      <Tabs.Screen name="shop" options={{ title: t('tabs.shop'), tabBarIcon: icon('bag-handle', 'bag-handle-outline') }} />
      {/* iPhone only: followed artists, artist pages and concerts. Android keeps K-pop in Shop (the website's pages). */}
      <Tabs.Screen
        name="kpop"
        options={{ title: t('tabs.kpop'), tabBarIcon: icon('musical-notes', 'musical-notes-outline'), href: Platform.OS === 'ios' ? undefined : null }}
      />
      <Tabs.Screen name="wishlist" options={{ title: t('tabs.wishlist'), tabBarIcon: icon('heart', 'heart-outline') }} />
      <Tabs.Screen
        name="cart"
        options={{
          title: t('tabs.cart'),
          tabBarIcon: icon('cart', 'cart-outline'),
          // Items in the cart, as the website last reported them (no badge when empty).
          tabBarBadge: cartCount > 0 ? (cartCount > 99 ? '99+' : cartCount) : undefined,
          tabBarAccessibilityLabel: cartCount > 0 ? t('tabs.cartCount', { n: cartCount }) : undefined,
        }}
      />
      <Tabs.Screen name="account" options={{ title: t('tabs.account'), tabBarIcon: icon('person', 'person-outline') }} />
    </Tabs>
  );
}
