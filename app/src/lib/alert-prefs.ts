/**
 * Alert settings (iPhone only): one switch per family, kept by the Kool Seoul server
 * (GET / PUT /api/preferences, server/src/preferences.ts). The last values are kept on the phone to show offline.
 * "Cart reminder" also turns the phone's own reminder on or off (lib/notifications.ts).
 */
import { File, Paths } from 'expo-file-system';

import { setCartReminderEnabled } from '@/lib/notifications';
import { callServer } from '@/lib/push-server';

/** The server's switches. kpopConcerts is not shown: no concert alerts in version 1. */
export const PREF_KEYS = [
  'backInStock',
  'priceDrop',
  'almostSoldOut',
  'newVariants',
  'wishlistReminder',
  'kpopReleases',
  'kpopConcerts',
  'orderTracking',
  'cartReminder',
  'promotions',
  'quietHours',
] as const;
export type PrefKey = (typeof PREF_KEYS)[number];
export type Prefs = Record<PrefKey, boolean>;

const copyFile = new File(Paths.document, 'alert-prefs.json');

function pick(raw: unknown): Prefs | null {
  if (!raw || typeof raw !== 'object') return null;
  const out = {} as Prefs;
  for (const key of PREF_KEYS) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v !== 'boolean') return null;
    out[key] = v;
  }
  return out;
}

/** The values last seen, for offline. */
export function savedPrefs(): Prefs | null {
  try {
    return copyFile.exists ? pick(JSON.parse(copyFile.textSync())) : null;
  } catch {
    return null;
  }
}

function keep(prefs: Prefs) {
  try {
    copyFile.write(JSON.stringify(prefs));
  } catch {}
  // The phone's own cart reminder follows the server's switch.
  void setCartReminderEnabled(prefs.cartReminder);
}

/** The server erased this phone's settings: its usual ones apply again, and are read at the next visit. */
export function forgetPrefs() {
  try {
    if (copyFile.exists) copyFile.delete();
  } catch {}
}

export async function loadPrefs(): Promise<Prefs> {
  const res = await callServer<{ prefs?: unknown }>('GET', '/api/preferences');
  const prefs = pick(res?.prefs);
  if (!prefs) throw new Error('bad answer');
  keep(prefs);
  return prefs;
}

/** Saves one switch. Throws when the server did not take it: the screen then puts the switch back. */
export async function savePref(key: PrefKey, value: boolean): Promise<Prefs> {
  const res = await callServer<{ prefs?: unknown }>('PUT', '/api/preferences', { [key]: value });
  const prefs = pick(res?.prefs);
  if (!prefs || prefs[key] !== value) throw new Error('not saved');
  keep(prefs);
  return prefs;
}
