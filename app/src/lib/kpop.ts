/**
 * K-pop (iPhone only): the shop's K-pop artists, the ones this phone follows, artist pages and concerts, from the
 * Kool Seoul server (server/src/kpop-api.ts). Following an artist is what turns on its alerts (new releases,
 * pre-orders, concerts); the two K-pop switches in Alert settings turn each kind on or off for all artists.
 *
 * The followed list is kept on the phone and sent whole to the server (PUT /api/kpop/follows), as the server
 * expects: a tap works offline and is sent when the server can be reached. The artist list is kept on the phone
 * too, for launch and offline.
 *
 * The server only has K-pop data when it runs with KPOP_ENABLED=1; otherwise the list is empty and the tab says so.
 */
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { language } from '@/lib/i18n';
import { askOnFollow } from '@/lib/notifications';
import { callServer } from '@/lib/push-server';

export type KpopGroup = {
  key: string;
  name: string;
  image: string | null;
  products: number;
  preorders: number;
  latestAt: string | null;
  followed: boolean;
};

export type KpopProduct = {
  handle: string;
  title: string;
  image: string | null;
  /** Cents, in the shop's currency. */
  price: number;
  available: boolean;
  preorder: boolean;
};

export type KpopConcert = {
  id: string;
  group: { key: string; name: string; inShop: boolean };
  title: string | null;
  city: string;
  country: string;
  venue: string | null;
  startsAt: string;
  ticketUrl: string | null;
  lightstick: { handle: string; title: string; image: string | null; price: number } | null;
};

export type KpopGroupPage = {
  key: string;
  name: string;
  image: string | null;
  followed: boolean;
  preorders: KpopProduct[];
  latest: KpopProduct[];
  lightsticks: KpopProduct[];
  concerts: KpopConcert[];
};

// ---- Followed artists ---------------------------------------------------------------------------------------
// `synced: false` = changed on the phone and not yet taken by the server. No file yet = never chosen on this phone:
// the server's list is taken as it is (an install that followed artists before keeps them).
type Follows = { keys: string[]; synced: boolean } | null;
const followsFile = new File(Paths.document, 'kpop-follows.json');

function loadFollows(): Follows {
  try {
    if (!followsFile.exists) return null;
    const f = JSON.parse(followsFile.textSync());
    if (!Array.isArray(f.keys)) return null;
    return { keys: f.keys.filter((k: unknown): k is string => typeof k === 'string'), synced: f.synced === true };
  } catch {
    return null;
  }
}

let follows: Follows = loadFollows();
let followedKeys: string[] = follows?.keys ?? [];
const followListeners = new Set<() => void>();

function setFollows(next: NonNullable<Follows>) {
  follows = next;
  followedKeys = next.keys;
  try {
    followsFile.write(JSON.stringify(next));
  } catch {}
  followListeners.forEach((l) => l());
}

/** The server erased this phone's data, followed artists included. */
export function forgetFollows() {
  if (follows) setFollows({ keys: [], synced: true });
}

let sending: Promise<void> | null = null;
/**
 * Sends the followed list until the server has the latest one (a tap made while a send is under way goes right
 * after it). Silent on failure: sent again at the next load.
 */
function sendFollows(): Promise<void> {
  if (!follows || follows.synced) return Promise.resolve();
  sending ??= (async () => {
    try {
      while (follows && !follows.synced) {
        const sent = follows.keys;
        await callServer('PUT', '/api/kpop/follows', { groups: sent });
        // Unchanged meanwhile: done. Changed: the loop sends the newer list.
        if (follows && follows.keys === sent) setFollows({ keys: sent, synced: true });
      }
    } catch {
    } finally {
      sending = null;
    }
  })();
  return sending;
}

/** The keys of the artists this phone follows. */
export function useFollowedKeys() {
  return useSyncExternalStore(
    (l) => {
      followListeners.add(l);
      return () => followListeners.delete(l);
    },
    () => followedKeys,
  );
}

export function setFollowed(key: string, followed: boolean) {
  const keys = followedKeys.filter((k) => k !== key);
  if (followed) keys.unshift(key);
  setFollows({ keys, synced: false });
  void sendFollows();
  if (followed) void askOnFollow();
}

/** The server's own idea of what is followed, for a phone that never chose here (see Follows). */
function adoptServerFollows(keys: string[]) {
  if (follows === null) setFollows({ keys, synced: true });
}

// ---- Artist list --------------------------------------------------------------------------------------------
type GroupsState = { groups: KpopGroup[] | null; status: 'idle' | 'loading' | 'error' | 'ok' };
const groupsFile = new File(Paths.document, 'kpop-groups.json');

function loadGroupsCopy(): KpopGroup[] | null {
  try {
    if (!groupsFile.exists) return null;
    const g = JSON.parse(groupsFile.textSync());
    return Array.isArray(g) ? g : null;
  } catch {
    return null;
  }
}

let groupsState: GroupsState = { groups: loadGroupsCopy(), status: 'idle' };
const groupListeners = new Set<() => void>();
function setGroupsState(next: GroupsState) {
  groupsState = next;
  groupListeners.forEach((l) => l());
}

/** The shop's K-pop artists (the copy on the phone until loaded) and how the last load went. */
export function useKpopGroups() {
  return useSyncExternalStore(
    (l) => {
      groupListeners.add(l);
      return () => groupListeners.delete(l);
    },
    () => groupsState,
  );
}

let loadingGroups: Promise<void> | null = null;
export function loadKpopGroups(): Promise<void> {
  loadingGroups ??= (async () => {
    setGroupsState({ ...groupsState, status: 'loading' });
    try {
      // A change made offline goes first, so the list comes back with it.
      await sendFollows();
      const { groups } = await callServer<{ groups: KpopGroup[] }>('GET', '/api/kpop/groups');
      adoptServerFollows(groups.filter((g) => g.followed).map((g) => g.key));
      try {
        groupsFile.write(JSON.stringify(groups));
      } catch {}
      setGroupsState({ groups, status: 'ok' });
    } catch {
      setGroupsState({ ...groupsState, status: 'error' });
    } finally {
      loadingGroups = null;
    }
  })();
  return loadingGroups;
}

// ---- Artist page and concerts -------------------------------------------------------------------------------
export async function loadKpopGroup(key: string): Promise<KpopGroupPage | 'unknown'> {
  try {
    return await callServer<KpopGroupPage>('GET', `/api/kpop/groups/${encodeURIComponent(key)}`);
  } catch (e) {
    if (e instanceof Error && /: 404$/.test(e.message)) return 'unknown';
    throw e;
  }
}

/** Upcoming concerts of followed artists, or of all artists. */
export async function loadKpopConcerts(all: boolean): Promise<KpopConcert[]> {
  await sendFollows();
  return (await callServer<{ concerts: KpopConcert[] }>('GET', `/api/kpop/concerts${all ? '?all=1' : ''}`)).concerts;
}

// ---- Display -------------------------------------------------------------------------------------------------
/** Prices from the server are in the shop's currency (US dollars). */
export function kpopPrice(cents: number) {
  try {
    return new Intl.NumberFormat(language === 'ja' ? 'ja-JP' : 'en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(2)}`;
  }
}

/** "Sat 14 Mar 2026" in the phone's language. */
export function concertDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(language === 'ja' ? 'ja-JP' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}
