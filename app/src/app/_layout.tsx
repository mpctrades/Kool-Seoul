import * as Notifications from 'expo-notifications';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { Brand } from '@/constants/brand';
import { openFromNotification, startNotifications } from '@/lib/notifications';
import { noteOpened } from '@/lib/push-server';

// iPhone: a koolseoul.com link that starts the app opens over the tabs, so there is a way back (+native-intent.ts).
export const unstable_settings = Platform.OS === 'ios' ? { anchor: '(tabs)' } : {};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    // The first page draws behind it; a short splash is enough.
    const timer = setTimeout(() => SplashScreen.hideAsync(), 600);
    // Notifications (and on Android their permission prompt) once the first page is showing.
    const notifTimer = setTimeout(startNotifications, 2500);
    return () => {
      clearTimeout(timer);
      clearTimeout(notifTimer);
    };
  }, []);

  // A notification was tapped: open its page. Checked at launch too (the tap may have started the app).
  useEffect(() => {
    function open(response: Notifications.NotificationResponse | null) {
      if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const data = response.notification.request.content.data ?? {};
      // Cart reminder: data.url. Server alerts: data.path (site path or "app:/…") and data.notificationId.
      const url = typeof data.path === 'string' ? data.path : data.url;
      if (data.notificationId != null) noteOpened(data.notificationId);
      Notifications.clearLastNotificationResponse();
      // Let the tabs mount first when the tap started the app.
      setTimeout(() => openFromNotification(typeof url === 'string' ? url : undefined), 300);
    }
    open(Notifications.getLastNotificationResponse());
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, []);

  // The website is light-only, so the app stays light.
  return (
    <ThemeProvider value={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, primary: Brand.pink, background: Brand.white } }}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="web" options={{ headerShown: true, headerTintColor: Brand.ink }} />
        {/* iPhone only: search. */}
        <Stack.Screen name="search" options={{ headerShown: true, headerTintColor: Brand.ink }} />
        {/* iPhone only: notification centre and alert settings (the screens send Android back to the tabs). */}
        <Stack.Screen name="notifications" options={{ headerShown: true, headerTintColor: Brand.ink }} />
        <Stack.Screen name="alert-settings" options={{ headerShown: true, headerTintColor: Brand.ink }} />
        {/* iPhone only: K-pop artist pages and the concert calendar. */}
        <Stack.Screen name="artist/[key]" options={{ headerShown: true, headerTintColor: Brand.ink }} />
        <Stack.Screen name="concerts" options={{ headerShown: true, headerTintColor: Brand.ink }} />
        {/* iPhone only: the app's orders and where each one is. */}
        <Stack.Screen name="orders" options={{ headerShown: true, headerTintColor: Brand.ink }} />
        <Stack.Screen name="order/[id]" options={{ headerShown: true, headerTintColor: Brand.ink }} />
        {/* iPhone only: help with an order, and Shop → Delete my account. */}
        <Stack.Screen name="help" options={{ headerShown: true, headerTintColor: Brand.ink }} />
        <Stack.Screen name="delete-account" options={{ headerShown: true, headerTintColor: Brand.ink }} />
        {/* iPhone only: explains alerts before the phone's permission prompt. */}
        <Stack.Screen name="alerts-intro" options={{ presentation: 'modal' }} />
      </Stack>
    </ThemeProvider>
  );
}
