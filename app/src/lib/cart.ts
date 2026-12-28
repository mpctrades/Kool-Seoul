import { useSyncExternalStore } from 'react';

import { SITE_URL } from '@/constants/brand';
import { noteCart } from '@/lib/notifications';

/**
 * The cart as last reported by a store page in any tab (item count + a signature of its contents).
 * Only kept while the app runs: the website's cart cookie is the source of truth.
 *  - count: the Cart tab's badge.
 *  - version: goes up each time the contents change, so the Cart tab reloads only when needed.
 *  - the cart reminder notification (lib/notifications.ts).
 */
let count = 0;
let signature: string | null = null;
let version = 0;
const listeners = new Set<() => void>();

/** A store page reported the cart (after each load and each cart change). */
export function noteCartReport(newCount: number, newSignature: string) {
  noteCart(newCount, newSignature);
  if (newSignature === signature && newCount === count) return;
  // The first report only tells what the cart already was: not a change.
  if (signature !== null) version += 1;
  signature = newSignature;
  count = Math.max(0, Math.floor(newCount));
  listeners.forEach((l) => l());
}

/**
 * The address that opens the checkout page `url` outside the WebView (Safari has none of the app's cookies, and the
 * checkout's own address then falls back to the home page): Shopify's cart link, made from the cart token that starts
 * the signature ("<token>?key=<key>|…"). Null when `url` is not the checkout of this cart (e.g. "Buy it now").
 */
export function checkoutLinkFor(url: string): string | null {
  const id = /\/checkouts\/(?:cn\/)?([A-Za-z0-9_-]+)/.exec(url)?.[1];
  const token = signature?.split('|')[0] ?? '';
  return id && token.startsWith(`${id}?key=`) ? `${SITE_URL}/cart/c/${token}` : null;
}

export function cartVersion() {
  return version;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Items in the cart (0 until a store page has reported it). */
export function useCartCount() {
  return useSyncExternalStore(subscribe, () => count);
}
