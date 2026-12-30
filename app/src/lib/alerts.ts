/**
 * The notification centre (iPhone only): the alerts the Kool Seoul server created for this phone
 * (GET /api/notifications), the unread count for the bell, and a copy kept on the phone for launch and offline.
 *
 * Order alerts belong to the shop account that placed the order. The server shows them only while that account is
 * signed in on the phone (it says so with `filter: 'account-v1'`); a server without that filter gets its order
 * alerts hidden here. When the signed-in account changes (sign-in, sign-out, someone else), the copy and the unread
 * count are cleared at once, and the list is loaded again once the server knows the new account.
 */
import { File, Paths } from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';

import { callServer, currentCustomerId, noteOpened, onAccountChange } from '@/lib/push-server';

export type AlertFamily = 'wishlist' | 'kpop' | 'orders' | 'deals';
export type AlertItem = {
  id: number;
  kind: string;
  family: AlertFamily;
  title: string;
  body: string;
  image: string | null;
  path: string | null;
  readAt: string | null;
  createdAt: string;
};

type State = {
  /** null: nothing loaded yet (no copy on the phone either). */
  items: AlertItem[] | null;
  /** Last load: 'loading', 'error' (server or connection) or 'ok'. */
  status: 'idle' | 'loading' | 'error' | 'ok';
};

/** The account filter this app needs from the server (server/src/notification-centre.ts). */
const SERVER_FILTER = 'account-v1';
const ORDER_KINDS = new Set(['order_update', 'preorder_shipped']);
const isOrderAlert = (n: Pick<AlertItem, 'kind' | 'family'>) => ORDER_KINDS.has(n.kind) || n.family === 'orders';

// ---- Copy on the phone ------------------------------------------------------------------------------------
// Saved with the account it was loaded for (null = signed out): another account never sees it.
type Saved = { customerId: string | null; items: AlertItem[] };
const copyFile = new File(Paths.document, 'alerts.json');

function loadCopy(): Saved | null {
  try {
    if (!copyFile.exists) return null;
    const s = JSON.parse(copyFile.textSync());
    if (!Array.isArray(s.items) || (s.customerId !== null && typeof s.customerId !== 'string')) return null;
    return { customerId: s.customerId, items: s.items.filter(valid) };
  } catch {
    return null;
  }
}

function saveCopy(saved: Saved | null) {
  try {
    if (saved) copyFile.write(JSON.stringify(saved));
    else if (copyFile.exists) copyFile.delete();
  } catch {}
}

function valid(n: unknown): n is AlertItem {
  const x = n as AlertItem;
  return !!x && typeof x.id === 'number' && typeof x.kind === 'string' && typeof x.title === 'string' && typeof x.body === 'string'
    && typeof x.createdAt === 'string';
}

// ---- State --------------------------------------------------------------------------------------------------
const initial = Platform.OS === 'ios' ? loadCopy() : null;
let copyOwner: string | null | undefined = initial?.customerId;
let state: State = { items: initial?.items ?? null, status: 'idle' };
// Goes up when the account changes: a load started before is thrown away.
let generation = 0;
// Marked read on the phone, not yet confirmed by the server (sent again before the next load).
const unsentReads = new Set<number>();

const listeners = new Set<() => void>();
function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * What may be shown now. Order alerts only for the account the copy belongs to, and not before a store page has
 * said who is signed in (the copy may be from before a sign-out made while the app was closed).
 */
function visible(items: AlertItem[] | null): AlertItem[] | null {
  if (!items) return items;
  const account = currentCustomerId();
  if (account === undefined || account !== copyOwner) return items.filter((n) => !isOrderAlert(n));
  return items;
}

let shown: { from: AlertItem[] | null; owner: string | null | undefined; account: string | null | undefined; result: AlertItem[] | null } | null = null;
function snapshot() {
  const account = currentCustomerId();
  if (!shown || shown.from !== state.items || shown.owner !== copyOwner || shown.account !== account) {
    shown = { from: state.items, owner: copyOwner, account, result: visible(state.items) };
  }
  return shown.result;
}

/** The alerts to show (newest first), or null before anything was loaded. */
export function useAlerts() {
  const items = useSyncExternalStore(subscribe, snapshot);
  const status = useSyncExternalStore(subscribe, () => state.status);
  return { items, status };
}

const unreadCount = () => (snapshot() ?? []).filter((n) => !n.readAt).length;

/** Unread alerts among those shown (the bell's number). */
export function useUnreadCount() {
  return useSyncExternalStore(subscribe, unreadCount);
}

// iPhone: the same number on the app's icon. Not while a list is loading: the push that opened the app already set it.
if (Platform.OS === 'ios') {
  let onIcon = -1;
  subscribe(() => {
    const count = unreadCount();
    if (state.items === null || state.status === 'loading' || count === onIcon) return;
    onIcon = count;
    void Notifications.setBadgeCountAsync(count).catch(() => {});
  });
}

// ---- Loading -------------------------------------------------------------------------------------------------
let loading: Promise<void> | null = null;

/** Loads the list from the server. Several calls at once share one request. */
export function loadAlerts(): Promise<void> {
  if (Platform.OS !== 'ios') return Promise.resolve();
  if (loading) return loading;
  const run: Promise<void> = (async () => {
    const gen = generation;
    set({ status: 'loading' });
    try {
      if (unsentReads.size) await sendReads([...unsentReads]);
      const account = currentCustomerId() ?? null;
      const res = await callServer<{ filter?: string; notifications?: unknown[] }>('GET', '/api/notifications');
      if (gen !== generation) return; // the account changed meanwhile: that load does the job
      let items = (res?.notifications ?? []).filter(valid);
      // Older server: it does not filter order alerts by account, so none are shown.
      if (res?.filter !== SERVER_FILTER) items = items.filter((n) => !isOrderAlert(n));
      items = items.map((n) => (unsentReads.has(n.id) ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n));
      copyOwner = account;
      saveCopy({ customerId: account, items });
      set({ items, status: 'ok' });
    } catch {
      if (gen === generation) set({ status: 'error' });
    }
  })().finally(() => {
    if (loading === run) loading = null;
  });
  loading = run;
  return run;
}

// Sign-in, sign-out or another account: clear at once, then load again once the server knows the new account.
if (Platform.OS === 'ios') {
  onAccountChange((customerId, registered) => {
    if (customerId === copyOwner && state.items !== null) {
      listeners.forEach((l) => l()); // order alerts of this account can show again
      return;
    }
    generation++;
    loading = null;
    unsentReads.clear();
    copyOwner = customerId;
    saveCopy(null);
    set({ items: [], status: 'loading' });
    void registered.then(() => loadAlerts());
  });
}

// ---- Read ----------------------------------------------------------------------------------------------------
async function sendReads(ids: number[]) {
  if (!ids.length) return;
  await callServer('POST', '/api/notifications/read', { ids });
  ids.forEach((id) => unsentReads.delete(id));
}

function markLocally(ids: number[]) {
  if (!state.items || !ids.length) return;
  const now = new Date().toISOString();
  const want = new Set(ids);
  const items = state.items.map((n) => (want.has(n.id) && !n.readAt ? { ...n, readAt: now } : n));
  saveCopy({ customerId: copyOwner ?? null, items });
  set({ items });
}

/** Tapped in the list: read, and counted as opened (like a tapped push). */
export function openedAlert(id: number) {
  markLocally([id]);
  // The server also marks it read. If that call is lost (offline), "read" is sent again before the next load.
  unsentReads.add(id);
  noteOpened(id);
}

/** "Mark all as read": the alerts shown, nothing else. */
export function markAllRead() {
  const ids = (snapshot() ?? []).filter((n) => !n.readAt).map((n) => n.id);
  if (!ids.length) return;
  markLocally(ids);
  ids.forEach((id) => unsentReads.add(id));
  void sendReads(ids).catch(() => {}); // sent again before the next load
}

/** The server erased this phone's data: nothing to show, and no copy kept. */
export function forgetAlerts() {
  generation++;
  loading = null;
  unsentReads.clear();
  saveCopy(null);
  set({ items: [], status: 'ok' });
}
