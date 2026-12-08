/**
 * Whether the customer is signed in to the shop, as last reported by a store page in any tab
 * (Shopify puts the customer id in `__st.cid` on every page when signed in).
 * Only kept while the app runs: at launch every tab loads fresh pages anyway.
 */
let signedIn = false;

export function noteSignedIn(value: boolean) {
  signedIn = value;
}

export function isSignedIn() {
  return signedIn;
}
