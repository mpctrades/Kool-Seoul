/**
 * Notifications:
 *  - Cart reminder (on the phone, no server): 24 h after the cart last changed, if it still has items.
 *  - Alerts from the Kool Seoul notification server (push-server.ts): wishlist back in stock / price drops,
 *    orders, new arrivals. Android channel "alerts", the one the server sends to.
 *  - Shop announcements (OneSignal): only when a OneSignal App ID is set (extra.oneSignalAppId, see app.config.js).
 * Both show as a pop-up on the screen; tapping one opens the right page in the app.
 */
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Linking, Platform } from 'react-native';
import type { NotificationClickEvent } from 'react-native-onesignal';

import { Brand } from '@/constants/brand';
import { t } from '@/lib/i18n';
import { openSitePage } from '@/lib/navigation';
import { registerDevice } from '@/lib/push-server';
import { isSiteUrl, isWebUrl, withoutLanguage } from '@/lib/site';

const CHANNEL = 'cart';
const CART_REMINDER = 'cart-reminder';
// 24 h in the store app. Test builds set a short delay (eas.json → preview → env) so it can be seen quickly.
const CART_DELAY_SECONDS = Number(process.env.EXPO_PUBLIC_CART_REMINDER_SECONDS) || (__DEV__ ? 30 : 24 * 60 * 60);

// The cart the last reminder was for: one reminder per cart, not a new one at every visit after it has shown.
const remindedFile = new File(Paths.document, 'cart-reminded.txt');
function remindedCart(): string {
  try {
    return remindedFile.exists ? remindedFile.textSync() : '';
  } catch {
    return '';
  }
}
function setRemindedCart(signature: string) {
  try {
    if (signature) remindedFile.write(signature);
    else if (remindedFile.exists) remindedFile.delete();
  } catch {}
}

// iPhone: the "Cart reminder" switch in Alert settings (app/alert-settings.tsx). The reminder is scheduled on the
// phone, so the switch is kept on the phone too (and on the server, which has the same setting). Android has no
// switch: its reminder always works as before.
const cartReminderOffFile = new File(Paths.document, 'cart-reminder-off.txt');
function cartReminderOff() {
  if (Platform.OS !== 'ios') return false;
  try {
    return cartReminderOffFile.exists;
  } catch {
    return false;
  }
}

/** iPhone: turn the phone's own cart reminder on or off. Off also cancels a reminder already waiting. */
export async function setCartReminderEnabled(on: boolean) {
  if (Platform.OS !== 'ios' || on === !cartReminderOff()) return;
  try {
    if (on) cartReminderOffFile.delete();
    else cartReminderOffFile.write('off');
  } catch {}
  if (on) return; // set again at the next cart report
  try {
    await Notifications.cancelScheduledNotificationAsync(CART_REMINDER);
  } catch {}
  // Not "reminded": turned on again later, the next cart report sets a new reminder.
  setRemindedCart('');
}

const oneSignalAppId: string | undefined = Constants.expoConfig?.extra?.oneSignalAppId || undefined;

// Shown even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Open a link from a notification inside the app: Cart and Home are tabs, other store pages open on their own screen. */
export function openFromNotification(url: string | undefined) {
  if (!url) return;
  // App screens named by the notification server: "app:/wishlist", "app:/orders/<id>".
  if (url.startsWith('app:/')) {
    const route = url.slice(4);
    if (router.canDismiss()) router.dismissAll();
    if (route.startsWith('/wishlist')) router.navigate('/wishlist');
    else if (route.startsWith('/orders')) {
      router.navigate('/account');
      // iPhone: the order's tracking screen ("app:/orders/<id>"), or the list. Android: the Account tab.
      const id = /^\/orders\/(\d+)/.exec(route)?.[1];
      if (Platform.OS === 'ios' && id) router.push({ pathname: '/order/[id]', params: { id } });
      else if (Platform.OS === 'ios') router.push('/orders');
    }
    // iPhone: K-pop alerts open the artist ("app:/kpop/<key>") or the concert ("app:/concerts?focus=<id>").
    else if (Platform.OS === 'ios' && route.startsWith('/kpop/')) {
      router.navigate('/kpop');
      router.push({ pathname: '/artist/[key]', params: { key: decodeURIComponent(route.slice(6).split('?')[0]) } });
    } else if (Platform.OS === 'ios' && route.startsWith('/concerts')) {
      const focus = new URLSearchParams(route.split('?')[1] ?? '').get('focus');
      router.navigate('/kpop');
      router.push({ pathname: '/concerts', params: focus ? { focus } : {} });
    } else router.navigate('/');
    return;
  }
  let path = url;
  if (isWebUrl(url)) {
    if (!isSiteUrl(url)) return;
    const u = new URL(url);
    path = u.pathname + u.search;
  }
  if (!path.startsWith('/') || path.startsWith('//')) return;
  const bare = withoutLanguage(path).split('?')[0].replace(/\/$/, '') || '/';
  if (bare === '/cart' || bare === '/') {
    // A page opened from the Shop menu sits on top of the tabs: close it so the tab shows.
    if (router.canDismiss()) router.dismissAll();
    router.navigate(bare === '/cart' ? '/cart' : '/');
  } else openSitePage(path);
}

let started = false;

/**
 * Once at launch: the pop-up channel, OneSignal, and on Android the permission prompt (Android 13+ asks once).
 * iPhone: no prompt at launch, see noteWishlistSize().
 */
export async function startNotifications() {
  if (started) return;
  started = true;
  if (Platform.OS === 'android') {
    // HIGH importance = the notification drops down over the screen, not only in the list.
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: t('notif.channel'),
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: Brand.pink,
    });
    await Notifications.setNotificationChannelAsync('alerts', {
      name: t('notif.alertsChannel'),
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: Brand.pink,
    });
  }
  if (oneSignalAppId) {
    try {
      const { OneSignal } = await import('react-native-onesignal');
      OneSignal.initialize(oneSignalAppId);
      OneSignal.Notifications.addEventListener('click', (event: NotificationClickEvent) => {
        const n = event.notification;
        const data = (n.additionalData ?? {}) as { url?: string };
        openFromNotification(data.url || n.launchURL);
      });
    } catch {
      // OneSignal missing from this build: announcements off, cart reminders still work.
    }
  }
  const current = await Notifications.getPermissionsAsync();
  if (Platform.OS !== 'ios' && !current.granted && current.canAskAgain) await Notifications.requestPermissionsAsync();
  // With the answer known: register this install, with a push token when notifications are allowed.
  void registerDevice();
}

let wishlistSize: number | null = null;

type AskReason = 'follow' | 'wishlist';
const explained = new Set<AskReason>();

/**
 * iPhone only: the screen that explains alerts (app/alerts-intro.tsx), whose "Continue" shows the phone's permission
 * prompt. Once for the first follow and once for the first wishlist item, and only while the phone can still ask.
 * After "Not now", the "Turn on" banners and Alert settings remain.
 */
async function explainThenAsk(reason: AskReason) {
  if (Platform.OS !== 'ios' || explained.has(reason)) return;
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted || !current.canAskAgain || explained.has(reason)) return;
    explained.add(reason);
    const shownFile = new File(Paths.document, `alerts-intro-${reason}.txt`);
    if (shownFile.exists) return;
    shownFile.write('shown');
    router.push({ pathname: '/alerts-intro', params: { reason } });
  } catch {
    // Never let a notification problem affect shopping or following.
  }
}

/**
 * iPhone only: explain alerts, then ask, when a product is added to the wishlist (iOS shows its prompt once, so not
 * at launch). The first report only tells what the wishlist already was: not an addition.
 */
export async function noteWishlistSize(size: number) {
  if (Platform.OS !== 'ios') return;
  const added = wishlistSize !== null && size > wishlistSize;
  wishlistSize = size;
  if (added) await explainThenAsk('wishlist');
}

/** iPhone only: an alert switched on for a product already saved. */
export async function askOnProductAlert() {
  await explainThenAsk('wishlist');
}

/** iPhone only: the first artist followed explains alerts, then asks. */
export async function askOnFollow() {
  await explainThenAsk('follow');
}

/** Whether alerts can show: 'on', 'ask' (the phone can still show its prompt) or 'settings' (only in Settings). */
export async function notificationState(): Promise<'on' | 'ask' | 'settings'> {
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted ? 'on' : p.canAskAgain ? 'ask' : 'settings';
  } catch {
    return 'on'; // unknown: say nothing
  }
}

/** "Turn on" in the app's screens, and "Continue" on the explanation screen: the phone's prompt if it can still show, else the app's page in Settings. */
export async function turnOnNotifications(): Promise<boolean> {
  try {
    const p = await Notifications.getPermissionsAsync();
    if (p.granted) return true;
    if (!p.canAskAgain) {
      await Linking.openSettings();
      return false;
    }
    const answer = await Notifications.requestPermissionsAsync();
    if (answer.granted) void registerDevice();
    return answer.granted;
  } catch {
    return false;
  }
}

/** The site reports the cart (item count + a signature of its contents) after each page load and cart change. */
export async function noteCart(count: number, signature: string) {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const existing = scheduled.find((n) => n.identifier === CART_REMINDER);
    if (count <= 0) {
      if (existing) await Notifications.cancelScheduledNotificationAsync(CART_REMINDER);
      // A reminder already shown no longer fits an empty cart: take it off the phone's list too.
      await Notifications.dismissNotificationAsync(CART_REMINDER);
      setRemindedCart('');
      return;
    }
    // iPhone, "Cart reminder" switched off: none is set.
    if (cartReminderOff()) {
      if (existing) await Notifications.cancelScheduledNotificationAsync(CART_REMINDER);
      return;
    }
    // Same cart as the reminder already waiting (keep its time), or already reminded once.
    if (remindedCart() === signature) return;
    // The cart changed: the reminder shown for the old cart goes, a new one is set below.
    await Notifications.dismissNotificationAsync(CART_REMINDER);
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;
    await Notifications.scheduleNotificationAsync({
      identifier: CART_REMINDER,
      content: {
        title: t('notif.cartTitle'),
        body: count === 1 ? t('notif.cartBody1') : t('notif.cartBodyN', { n: count }),
        data: { url: '/cart', sig: signature },
        color: Brand.pink,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: CART_DELAY_SECONDS,
        channelId: CHANNEL,
      },
    });
    setRemindedCart(signature);
  } catch {
    // Never let a reminder problem affect shopping.
  }
}
