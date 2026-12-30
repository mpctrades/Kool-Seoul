/**
 * The wishlist for the native Wishlist tab (iPhone only; Android shows the website's wishlist page).
 *
 * The website stays the source of truth: the theme keeps the list in the WebView's localStorage "mpcWishlist"
 * ([{h: handle, t: time added, …}, …], newest first; theme asset mpc-wishlist.js) and every store page reports it (APP_MODE_SCRIPT → 'wishlist' message). The app keeps the
 * last report on the phone, so the tab has something to show at launch and offline.
 *
 * Removing an item here also removes it from the website: the change is written into localStorage through a store
 * page that is open in one of the tabs (all WebViews of the app share it). Until a report comes back without the
 * product, it stays "pending": a report that still has it gets it removed again, and it is not shown meanwhile.
 *
 * No account is needed (GUEST_WISHLIST_SCRIPT, lib/app-mode.ts): a guest's list lives on the phone the same way, and the
 * theme adds it to the account at sign-in.
 *
 * Product details (title, brand, picture, price, stock) come from the shop's public product JSON, in the phone's
 * language and the shop's currency.
 */
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { SITE_HOST } from '@/constants/brand';
import { bagScript } from '@/lib/app-mode';
import { language } from '@/lib/i18n';
import { forgetAlertsOf } from '@/lib/product-alerts';
import { noteWishlist } from '@/lib/push-server';
import { hostOf, siteUrl } from '@/lib/site';

const WL_KEY = 'mpcWishlist';
const HANDLE = /^[a-z0-9][a-z0-9-]{0,254}$/i;

// ---- Saved on the phone ---------------------------------------------------------------------------------
type Saved = { handles: string[]; pending: string[] };
const savedFile = new File(Paths.document, 'wishlist.json');

function load(): Saved {
  try {
    if (!savedFile.exists) return { handles: [], pending: [] };
    const s = JSON.parse(savedFile.textSync());
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((h): h is string => typeof h === 'string' && HANDLE.test(h)) : []);
    return { handles: list(s.handles), pending: list(s.pending) };
  } catch {
    return { handles: [], pending: [] };
  }
}

const initial = load();
/** As the website last reported it (newest first: the theme adds new products at the front). */
let reported: string[] = initial.handles;
/** Removed in the app, not yet confirmed by a report from the website. */
let pending = new Set(initial.pending);
/** Whether a store page has reported the list since launch (before that, `reported` is the copy saved on the phone). */
let fresh = false;
let shown: string[] = computeShown();

function computeShown() {
  return reported.filter((h) => !pending.has(h));
}

function save() {
  try {
    savedFile.write(JSON.stringify({ handles: reported, pending: [...pending] }));
  } catch {}
}

const listeners = new Set<() => void>();
function changed() {
  shown = computeShown();
  save();
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Product handles on the wishlist, newest first. */
export function useWishlist() {
  return useSyncExternalStore(subscribe, () => shown);
}

// ---- Store pages that can take a change ---------------------------------------------------------------------
type Page = { url: () => string; run: (js: string) => void };
const pages = new Set<Page>();

/** A SiteWebView: the app can write the wishlist through it while it shows a koolseoul.com page. */
export function registerWishlistPage(page: Page) {
  pages.add(page);
  return () => {
    pages.delete(page);
  };
}

/** Removes `handles` from the website's list; the page's own setItem hook then reports the new list. */
function removalScript(handles: string[]) {
  return `(function () {
  try {
    var rm = ${JSON.stringify(handles)};
    var a = JSON.parse(localStorage.getItem(${JSON.stringify(WL_KEY)}) || '[]');
    if (!Array.isArray(a)) return;
    var b = a.filter(function (i) { return !(i && rm.indexOf(i.h) >= 0); });
    if (b.length === a.length) return;
    localStorage.setItem(${JSON.stringify(WL_KEY)}, JSON.stringify(b));
    // The theme repaints its hearts on this event (it only comes from other pages by itself). Its account sync
    // (signed in) sees the product missing at the next sync and removes it from the account too.
    window.dispatchEvent(new StorageEvent('storage', { key: ${JSON.stringify(WL_KEY)} }));
  } catch (e) {}
})(); true;`;
}

/** Same origin as the theme's localStorage (not the myshopify.com or checkout hosts). */
function onSite(url: string) {
  return hostOf(url) === SITE_HOST;
}

function sendRemovals() {
  if (!pending.size) return;
  const script = removalScript([...pending]);
  // One page is enough: they share localStorage.
  for (const page of pages) {
    if (!onSite(page.url())) continue;
    page.run(script);
    return;
  }
}

// ---- Reports from the website -------------------------------------------------------------------------------

/** A store page reported its wishlist (after each load and each change). `run` runs a script in that page. */
export function noteWishlistReport(handles: string[], pageUrl: string, run: (js: string) => void) {
  const list = [...new Set(handles.filter((h) => HANDLE.test(h)))];
  // Removed in the app: confirmed once the website no longer has it; still there = this page has not taken it yet.
  const stillThere = list.filter((h) => pending.has(h));
  for (const h of [...pending]) if (!list.includes(h)) pending.delete(h);
  if (stillThere.length && onSite(pageUrl)) run(removalScript(stillThere));

  const same = fresh && list.length === reported.length && list.every((h, i) => h === reported[i]);
  fresh = true;
  if (same && !stillThere.length) return;
  forgetAlertsOf(reported.filter((h) => !list.includes(h)));
  reported = list;
  changed();
}

/** The heart on the native screen: off the list now, off the website as soon as a store page can take it. */
export function removeFromWishlist(handle: string) {
  if (!reported.includes(handle) || pending.has(handle)) return;
  pending.add(handle);
  forgetAlertsOf([handle]);
  changed();
  noteWishlist(reported.filter((h) => !pending.has(h)));
  sendRemovals();
}

/** The account was deleted: its list leaves this iPhone too, on the website's side and here. */
export function clearWishlist() {
  const all = [...reported];
  const page = [...pages].find((p) => onSite(p.url()));
  page?.run(`(function () {
  try {
    localStorage.setItem(${JSON.stringify(WL_KEY)}, '[]');
    ['kswl_owner', 'kswl_base', 'ksGuestWishlist'].forEach(function (k) { localStorage.removeItem(k); });
    window.dispatchEvent(new StorageEvent('storage', { key: ${JSON.stringify(WL_KEY)} }));
  } catch (e) {}
})(); true;`);
  forgetAlertsOf(all);
  // Without a page to write to, the next one that opens takes them off.
  pending = page ? new Set() : new Set(all);
  if (page) reported = [];
  changed();
}

/**
 * Saves the product of the page shown, through `run` (a script in that page): the page's own heart is tapped, so the
 * website's rules apply (it keeps the account's list up to date; a guest's stays on the phone). The page then reports
 * the new list.
 */
export function saveOnPage(handle: string, run: (js: string) => void) {
  // Removed a moment ago and not yet confirmed: simply keep it.
  if (pending.delete(handle)) changed();
  run(`(function () {
  var h = ${JSON.stringify(handle)}, tries = 0;
  (function save() {
    try {
      var a = JSON.parse(localStorage.getItem(${JSON.stringify(WL_KEY)}) || '[]');
      if (Array.isArray(a) && a.some(function (i) { return i && i.h === h; })) { window.dispatchEvent(new StorageEvent('storage', { key: ${JSON.stringify(WL_KEY)} })); return; }
    } catch (e) {}
    var list = document.querySelectorAll('.mpcwl-h');
    for (var i = 0; i < list.length; i++) if (list[i].getAttribute('data-h') === h) { list[i].click(); return; }
    if (++tries < 12) setTimeout(save, 250);
  })();
})(); true;`);
}

/**
 * The website's storage has no wishlist at all: new, or cleared by iOS (it does that to websites left unused). The copy
 * kept by the app goes back, for a guest; signed in, the theme gets the list from the account.
 */
export function noteWishlistMissing(run: (js: string) => void) {
  if (!shown.length) return;
  run(`(function () {
  function put() {
    try {
      if ((window.MPCWL && window.MPCWL.ks) || localStorage.getItem(${JSON.stringify(WL_KEY)}) !== null) return;
      localStorage.setItem(${JSON.stringify(WL_KEY)}, JSON.stringify(${JSON.stringify(shown)}.map(function (h) { return { h: h, t: Date.now(), b: 1 }; })));
      window.dispatchEvent(new StorageEvent('storage', { key: ${JSON.stringify(WL_KEY)} }));
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', put); else put();
})(); true;`);
}

// ---- Add to bag ---------------------------------------------------------------------------------------------
const BAG_ANSWER_MS = 20_000;
const bagWaiting = new Map<number, (added: number[]) => void>();
let bagToken = 0;

/** Puts one of each variant in the bag through an open store page. Answers the variants added; null: no answer. */
export function addToBag(variants: number[]): Promise<number[] | null> {
  const page = [...pages].find((p) => onSite(p.url()));
  if (!page || !variants.length) return Promise.resolve(null);
  const token = ++bagToken;
  return new Promise((resolve) => {
    const finish = (added: number[] | null) => {
      clearTimeout(late);
      bagWaiting.delete(token);
      resolve(added);
    };
    const late = setTimeout(() => finish(null), BAG_ANSWER_MS);
    bagWaiting.set(token, finish);
    page.run(bagScript(token, variants));
  });
}

export function noteBagAnswer(token: number, added: number[]) {
  bagWaiting.get(token)?.(added);
}

// ---- Product details ----------------------------------------------------------------------------------------
export type WishlistProduct = {
  handle: string;
  title: string;
  vendor: string;
  image: string | null;
  /** In the shop's smallest unit ×100, as Shopify gives it (also for yen). */
  price: number;
  compareAtPrice: number | null;
  /** Some variants cost more: "from" before the price. */
  priceVaries: boolean;
  available: boolean;
  /** What "Add" puts in the bag; null when there are versions to choose from. (Missing in copies saved before.) */
  variantId?: number | null;
  /** When it was seen in stock again after being sold out: "Back in stock" for a week, as on the website. */
  backAt?: number;
};

const BACK_FOR_MS = 7 * 86400_000;
export function isBackInStock(p: WishlistProduct, now = Date.now()) {
  return p.available && p.backAt !== undefined && now - p.backAt < BACK_FOR_MS;
}

export type ProductResult = WishlistProduct | 'gone';

const details = new Map<string, { at: number; value: ProductResult }>();
const DETAILS_TTL_MS = 5 * 60 * 1000;
let currency: { at: number; code: string } | null = null;

// The last details seen, kept on the phone: shown when the shop cannot be reached (offline launch).
const detailsFile = new File(Paths.document, 'wishlist-products.json');
type SavedDetails = { currency: string | null; products: Record<string, WishlistProduct> };
const savedDetails: SavedDetails = (() => {
  try {
    if (!detailsFile.exists) return { currency: null, products: {} };
    const s = JSON.parse(detailsFile.textSync());
    const products: Record<string, WishlistProduct> = {};
    for (const [h, p] of Object.entries((s?.products ?? {}) as Record<string, WishlistProduct>)) {
      if (HANDLE.test(h) && p && typeof p.title === 'string' && typeof p.price === 'number') products[h] = p;
    }
    return { currency: typeof s?.currency === 'string' && /^[A-Z]{3}$/.test(s.currency) ? s.currency : null, products };
  } catch {
    return { currency: null, products: {} };
  }
})();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** Written a moment after the last change, for the products still on the list only. */
function saveDetailsSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const products: Record<string, WishlistProduct> = {};
    for (const h of reported) if (savedDetails.products[h]) products[h] = savedDetails.products[h];
    savedDetails.products = products;
    try {
      detailsFile.write(JSON.stringify(savedDetails));
    } catch {}
  }, 1000);
}

function absoluteImage(src: unknown): string | null {
  if (typeof src !== 'string' || !src) return null;
  const url = src.startsWith('//') ? `https:${src}` : src;
  // A smaller picture from Shopify's CDN: enough for a list row, much lighter.
  return /cdn\.shopify\.com|\/cdn\/shop\//.test(url) && !/[?&]width=/.test(url) ? `${url}${url.includes('?') ? '&' : '?'}width=300` : url;
}

/** One product, from the shop (cached a few minutes). 'gone': the shop no longer has it (deleted or unpublished). */
export async function loadProduct(handle: string, force = false): Promise<ProductResult> {
  const cached = details.get(handle);
  if (cached && !force && Date.now() - cached.at < DETAILS_TTL_MS) return cached.value;
  let res: Response;
  try {
    res = await fetch(siteUrl(`/products/${encodeURIComponent(handle)}.js`), { headers: { Accept: 'application/json' } });
    if (res.status !== 404 && !res.ok) throw new Error(`product ${handle}: ${res.status}`);
  } catch (e) {
    // Not reachable: the details last seen, if any (not cached, so they are loaded again when possible).
    const last = cached?.value ?? savedDetails.products[handle];
    if (last) return last;
    throw e;
  }
  let value: ProductResult;
  if (res.status === 404) value = 'gone';
  else {
    const p = await res.json();
    const variants: { id: number; price: number; compare_at_price: number | null; available: boolean }[] = Array.isArray(p.variants) ? p.variants : [];
    const v = variants.find((x) => x.available) ?? variants[0];
    const price = typeof v?.price === 'number' ? v.price : Number(p.price) || 0;
    const compare = typeof v?.compare_at_price === 'number' ? v.compare_at_price : null;
    value = {
      handle,
      title: String(p.title ?? handle),
      vendor: typeof p.vendor === 'string' ? p.vendor : '',
      image: absoluteImage(p.featured_image ?? p.images?.[0]),
      price,
      compareAtPrice: compare && compare > price ? compare : null,
      priceVaries: !!p.price_varies,
      available: p.available === true,
      variantId: variants.length === 1 && typeof v?.id === 'number' ? v.id : null,
    };
    const before = savedDetails.products[handle];
    if (value.available && before) value.backAt = before.available ? before.backAt : Date.now();
  }
  details.set(handle, { at: Date.now(), value });
  if (value === 'gone') delete savedDetails.products[handle];
  else savedDetails.products[handle] = value;
  saveDetailsSoon();
  return value;
}

/** The currency the shop gives prices in for this phone (from its cart), USD until known. */
export async function loadCurrency(): Promise<string> {
  if (currency && Date.now() - currency.at < DETAILS_TTL_MS) return currency.code;
  try {
    const res = await fetch(siteUrl('/cart.js'), { headers: { Accept: 'application/json' } });
    const code = res.ok ? (await res.json()).currency : null;
    if (typeof code === 'string' && /^[A-Z]{3}$/.test(code)) {
      currency = { at: Date.now(), code };
      if (savedDetails.currency !== code) {
        savedDetails.currency = code;
        saveDetailsSoon();
      }
    }
  } catch {}
  return currency?.code ?? savedDetails.currency ?? 'USD';
}

export function formatPrice(cents: number, code: string) {
  try {
    return new Intl.NumberFormat(language === 'ja' ? 'ja-JP' : 'en-US', { style: 'currency', currency: code }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${code}`;
  }
}
