/**
 * Which alerts each saved product has (iPhone only): "Back in stock" and "Price drop", the two the server keeps per
 * product. Only the choices that differ from the usual (both on) are kept on the phone. Android has no such choice:
 * nothing is ever written there and both stay on.
 */
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

export type ProductAlerts = { backInStock: boolean; priceDrop: boolean };
export type ProductAlertKey = keyof ProductAlerts;

const BOTH: ProductAlerts = { backInStock: true, priceDrop: true };
const file = new File(Paths.document, 'product-alerts.json');

const chosen: Record<string, ProductAlerts> = (() => {
  const out: Record<string, ProductAlerts> = {};
  try {
    const saved = file.exists ? JSON.parse(file.textSync()) : {};
    for (const [handle, a] of Object.entries(saved as Record<string, ProductAlerts>)) {
      if (typeof a?.backInStock === 'boolean' && typeof a?.priceDrop === 'boolean') out[handle] = { backInStock: a.backInStock, priceDrop: a.priceDrop };
    }
  } catch {}
  return out;
})();

const listeners = new Set<() => void>();
function changed() {
  try {
    file.write(JSON.stringify(chosen));
  } catch {}
  listeners.forEach((l) => l());
}

export function alertsOf(handle: string): ProductAlerts {
  return chosen[handle] ?? BOTH;
}

export function setAlertsOf(handle: string, alerts: ProductAlerts) {
  chosen[handle] = alerts;
  changed();
}

/** No longer saved: saved again later, it has both alerts, as usual. */
export function forgetAlertsOf(handles: string[]) {
  const known = handles.filter((h) => chosen[h]);
  if (!known.length) return;
  known.forEach((h) => delete chosen[h]);
  changed();
}

export function useProductAlerts(handle: string) {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => alertsOf(handle),
  );
}
