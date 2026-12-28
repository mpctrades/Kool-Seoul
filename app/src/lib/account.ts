import { useSyncExternalStore } from 'react';

/**
 * Whether the customer is signed in to the shop, as last reported by a store page in any tab
 * (Shopify puts the customer id in `__st.cid` on every page when signed in).
 * Only kept while the app runs: at launch every tab loads fresh pages anyway.
 */
let signedIn: boolean | undefined;
const listeners = new Set<() => void>();

export function noteSignedIn(value: boolean) {
  if (value === signedIn) return;
  signedIn = value;
  listeners.forEach((l) => l());
}

export function isSignedIn() {
  return signedIn === true;
}

/** The same, for a screen: undefined until a store page has said. */
export function useSignedIn() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => signedIn,
  );
}
