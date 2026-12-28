/**
 * The Kool Seoul notification server (server/ in this repository, https://api.koolseoul.com):
 *  - registers this install (random id, language, time zone, Expo push token) for push alerts;
 *  - keeps the server's copy of the wishlist, read from the website (back in stock, price drops);
 *  - tells it which alert was opened.
 * Never blocks shopping: every call is best effort and silent on failure.
 */
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { getLocales } from 'expo-localization';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { SITE_URL } from '@/constants/brand';
import { language } from '@/lib/i18n';
import { alertsOf, setAlertsOf, type ProductAlertKey, type ProductAlerts } from '@/lib/product-alerts';

/**
 * Development builds only: a test server on the developer's Mac instead of the live one, set in app/.env.local
 * (never committed) as EXPO_PUBLIC_DEV_PUSH_API=http://localhost:3999, then a full reload. Only local addresses are
 * accepted. Store and preview builds are not development builds (__DEV__ is false): they always use the live server.
 */
const LOCAL_SERVER = /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})(:\d{1,5})?$/;
function devServer(): string | undefined {
  if (!__DEV__) return undefined;
  const url = process.env.EXPO_PUBLIC_DEV_PUSH_API?.trim().replace(/\/$/, '');
  if (!url) return undefined;
  if (!LOCAL_SERVER.test(url)) {
    console.warn(`EXPO_PUBLIC_DEV_PUSH_API ignored (not a local address): ${url}`);
    return undefined;
  }
  console.warn(`Development build: alerts server is ${url}, not the live one`);
  return url;
}

const API: string = devServer() || (Constants.expoConfig?.extra?.pushApi as string | undefined) || 'https://api.koolseoul.com';
const PROJECT_ID: string | undefined = Constants.expoConfig?.extra?.eas?.projectId;

// ---- Install id: random, kept on the phone, erased with the app. -------------------------------------
const idFile = new File(Paths.document, 'install-id.txt');
function randomId() {
  const hex = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 32; i++) s += hex[Math.floor(Math.random() * 16)];
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
let installId = '';
function getInstallId() {
  if (installId) return installId;
  try {
    if (idFile.exists) installId = idFile.textSync().trim();
  } catch {}
  if (!/^[A-Za-z0-9-]{16,128}$/.test(installId)) {
    installId = randomId();
    try {
      idFile.write(installId);
    } catch {}
  }
  return installId;
}

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-install-id': getInstallId() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

// ---- Device registration ---------------------------------------------------------------------------
let registered: Promise<boolean> | null = null;

// The signed-in customer, as signed by the theme (valid 24 h on the server): links order alerts to this phone.
// Only kept while the app runs; each store page sends it again. null = signed out.
type CustomerLink = { customerId: string; ts: number; sig: string };
let customer: CustomerLink | null | undefined;

/** The theme reported who is signed in: register again when it changed (sign-in, sign-out, other account). */
export function noteCustomerLink(link: CustomerLink | null) {
  const changed = (customer?.customerId ?? null) !== (link?.customerId ?? null) || customer === undefined;
  customer = link;
  if (!changed) return;
  const done = registerDevice();
  for (const listener of accountListeners) listener(link?.customerId ?? null, done);
}

/**
 * The shop account linked to this phone: its id, null when signed out, undefined until a store page has said
 * (the server then has no account linked either: each registration sends the current one).
 */
export function currentCustomerId(): string | null | undefined {
  return customer === undefined ? undefined : (customer?.customerId ?? null);
}

type AccountListener = (customerId: string | null, registered: Promise<boolean>) => void;
const accountListeners = new Set<AccountListener>();
/**
 * Called when a store page reports another account than before (sign-in, sign-out, other person), with the
 * registration that tells the server. Returns the unsubscribe function.
 */
export function onAccountChange(listener: AccountListener) {
  accountListeners.add(listener);
  return () => {
    accountListeners.delete(listener);
  };
}

async function pushToken(): Promise<string | undefined> {
  try {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted || !PROJECT_ID) return undefined;
    return (await Notifications.getExpoPushTokenAsync({ projectId: PROJECT_ID })).data;
  } catch {
    // No Firebase in this build, or no network: alerts wait for the next launch.
    return undefined;
  }
}

/** At launch, after the notification permission question: register (again) with the current push token. */
export function registerDevice(): Promise<boolean> {
  registered = (async () => {
    try {
      const locale = getLocales()[0];
      const country = locale?.regionCode && /^[A-Za-z]{2}$/.test(locale.regionCode) ? locale.regionCode : undefined;
      const token = await pushToken();
      await call('PUT', '/api/device', {
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        language,
        pushToken: token ?? null,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...(country ? { country } : {}),
        // No customer (not told yet, or signed out) = unlinked; the next store page links it again.
        customer: customer ?? null,
      });
      return true;
    } catch {
      return false;
    }
  })();
  return registered;
}

async function ready() {
  return (await (registered ?? registerDevice())) || (await registerDevice());
}

/**
 * A call to the server for the app's own screens (notification centre, alert settings), once this install is
 * registered. Unlike the background calls above, it throws on failure so the screen can say so.
 */
export async function callServer<T>(method: 'GET' | 'PUT' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  if (!(await ready())) throw new Error('not registered');
  return (await call(method, path, body)) as T;
}

// ---- Wishlist ---------------------------------------------------------------------------------------
// The website keeps the wishlist on the phone (product handles). The server needs each product's id, a
// variant and the price when it was added, so the app reads them from the shop's public product JSON.
type Seen = { priceAdded: number; addedAt: string };
const seenFile = new File(Paths.document, 'wishlist-seen.json');
function loadSeen(): Record<string, Seen> {
  try {
    return seenFile.exists ? JSON.parse(seenFile.textSync()) : {};
  } catch {
    return {};
  }
}

/** The product's price when it was put on the wishlist (as first seen by the app), for "price dropped". */
export function priceWhenAdded(handle: string): number | undefined {
  return loadSeen()[handle]?.priceAdded;
}

let lastSent = '';
let timer: ReturnType<typeof setTimeout> | undefined;

// The wishlist as pages last reported it: the Wishlist tab reloads only when it changed (web-tab.tsx).
let seenKey: string | undefined;
let version = 0;
/** Goes up each time a page reports a different wishlist. */
export function wishlistVersion() {
  return version;
}

/** The site reported its wishlist (after each page load and change). Sent to the server shortly after. */
export function noteWishlist(handles: string[]) {
  const list = [...new Set(handles.filter((h) => /^[a-z0-9][a-z0-9-]{0,254}$/i.test(h)))].slice(0, 200);
  const key = list.join(',');
  if (seenKey !== undefined && key !== seenKey) version++;
  seenKey = key;
  if (key === lastSent) {
    // iPhone: a product removed and saved again at once. The removal still waiting must not go, and the product may
    // have other alerts than before.
    if (Platform.OS === 'ios') {
      clearTimeout(timer);
      void sendChangedAlerts(list);
    }
    return;
  }
  clearTimeout(timer);
  timer = setTimeout(() => void syncWishlist(list, key), 1500);
}

// What was last sent for each product: sent again when the product cannot be read at the next sync (no
// connection, the shop busy), so the server does not delete it and stop its alerts.
type SentItem = Record<string, unknown> & { handle: string };
const sentFile = new File(Paths.document, 'wishlist-sent.json');
function loadSent(): Record<string, SentItem> {
  try {
    return sentFile.exists ? JSON.parse(sentFile.textSync()) : {};
  } catch {
    return {};
  }
}

/** One product as the server wants it; 'gone' when the shop no longer has it; throws when it could not be read. */
async function wishlistItem(handle: string, seen: Record<string, Seen>, now: string): Promise<SentItem | 'gone'> {
  const res = await fetch(`${SITE_URL}/products/${encodeURIComponent(handle)}.js`, { headers: { Accept: 'application/json' } });
  if (res.status === 404) return 'gone';
  if (!res.ok) throw new Error(`product ${handle}: ${res.status}`);
  const p = await res.json();
  const variants: { id: number; price: number; available: boolean; title?: string }[] = p.variants ?? [];
  const v = variants.find((x) => x.available) ?? variants[0];
  if (!p.id || !v) return 'gone';
  const first = (seen[handle] ??= { priceAdded: v.price, addedAt: now });
  return {
    productId: p.id,
    variantId: v.id,
    handle,
    priceAdded: first.priceAdded,
    price: v.price,
    available: !!v.available,
    addedAt: first.addedAt,
    variantTitle: variants.length > 1 ? (v.title ?? null) : null,
    vendor: p.vendor ?? null,
    alerts: alertsOf(handle),
  };
}

async function syncWishlist(handles: string[], key: string) {
  try {
    if (!(await ready())) return;
    const seen = loadSeen();
    const sent = loadSent();
    const now = new Date().toISOString();
    const items: SentItem[] = [];
    for (const handle of handles) {
      let item: SentItem | 'gone';
      try {
        item = await wishlistItem(handle, seen, now);
      } catch {
        // Not read this time: what the server already has stays. Never sent before: the whole sync waits for the
        // next report rather than leave the product out (the server would delete it).
        if (!sent[handle]) return;
        item = { ...sent[handle], alerts: alertsOf(handle) };
      }
      if (item !== 'gone') items.push(item);
    }
    for (const h of Object.keys(seen)) if (!handles.includes(h)) delete seen[h];
    try {
      seenFile.write(JSON.stringify(seen));
    } catch {}
    await call('PUT', '/api/wishlist', { items });
    try {
      sentFile.write(JSON.stringify(Object.fromEntries(items.map((i) => [i.handle, i]))));
    } catch {}
    // A switch changed while this was being sent (iPhone): the server gets the latest choice.
    for (const i of items) if (i.alerts !== alertsOf(i.handle)) await sendAlerts(i);
    lastSent = key;
  } catch {
    // Tried again at the next report.
  }
}

async function sendAlerts(item: SentItem) {
  const alerts = alertsOf(item.handle);
  await call('PATCH', `/api/wishlist/${item.productId}/alerts`, alerts);
  const sent = loadSent();
  if (!sent[item.handle]) return;
  sent[item.handle].alerts = alerts;
  try {
    sentFile.write(JSON.stringify(sent));
  } catch {}
}

/** The alerts the server does not have yet, for the products already sent. Silent: tried again at the next report. */
async function sendChangedAlerts(handles: string[]) {
  const sent = loadSent();
  const changed = handles.flatMap((h) => {
    const had = sent[h]?.alerts as ProductAlerts | undefined;
    const want = alertsOf(h);
    return had && (had.backInStock !== want.backInStock || had.priceDrop !== want.priceDrop) ? [sent[h]] : [];
  });
  if (!changed.length) return;
  try {
    if (!(await ready())) return;
    for (const item of changed) await sendAlerts(item);
  } catch {}
}

/**
 * One alert of one saved product, on or off (iPhone). A product the server does not have yet gets it with the next
 * wishlist sync, seconds after it is saved. Throws, with the switch put back, when the server did not take it.
 */
export async function saveProductAlert(handle: string, key: ProductAlertKey, on: boolean) {
  const before = alertsOf(handle)[key];
  setAlertsOf(handle, { ...alertsOf(handle), [key]: on });
  const item = loadSent()[handle];
  if (!item) return;
  try {
    if (!(await ready())) throw new Error('not registered');
    await sendAlerts(item);
  } catch (e) {
    setAlertsOf(handle, { ...alertsOf(handle), [key]: before });
    throw e;
  }
}

// ---- Cart ---------------------------------------------------------------------------------------------
// The cart token links an order paid in the app to this phone (order confirmed, shipped, delivered alerts).
// No product title is sent: the cart reminder stays the one the app schedules on the phone.
let lastCart = '';
export function noteCart(cart: { token: string; itemCount: number; total: number; image: string | null }) {
  if (cart.itemCount <= 0) return;
  const key = `${cart.token}|${cart.itemCount}|${cart.total}`;
  if (key === lastCart) return;
  lastCart = key;
  void ready()
    .then((ok) => (ok ? call('PUT', '/api/cart', { ...cart, firstTitle: null }) : undefined))
    .catch(() => {
      lastCart = ''; // tried again at the next report
    });
}

// ---- Delete the app's data (iPhone, app/delete-account.tsx) ------------------------------------------------
/**
 * The server erases everything it holds for this install (DELETE /api/device): push address, wishlist copy, followed
 * artists, orders paid in the app, notifications, settings. Throws when it did not. The next call registers a new
 * install, with another id: nothing links it to the old one.
 */
export async function deleteServerData() {
  await callServer('DELETE', '/api/device');
  clearTimeout(timer);
  registered = null;
  installId = '';
  lastSent = '';
  lastCart = '';
  for (const file of [idFile, seenFile, sentFile]) {
    try {
      if (file.exists) file.delete();
    } catch {}
  }
}

// ---- Opened alerts ----------------------------------------------------------------------------------
export function noteOpened(notificationId: unknown) {
  if (typeof notificationId !== 'number' && !(typeof notificationId === 'string' && /^\d+$/.test(notificationId))) return;
  void ready().then((ok) => ok && call('POST', `/api/notifications/${notificationId}/opened`).catch(() => {}));
}
