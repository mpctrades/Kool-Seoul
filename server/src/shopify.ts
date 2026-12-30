/** The app's languages: English is the site's main language (at /), Japanese lives under /ja. */
export type Language = 'en' | 'ja';
export const LANGUAGES: readonly Language[] = ['en', 'ja'];
/** The shop's main language: its pages have no prefix, and its texts are the fallback. */
export const BASE_LANGUAGE: Language = 'en';
/** Languages translated on the site (Shopify Translate & Adapt), each under /<code>. */
export const TRANSLATED_LANGUAGES: readonly Language[] = LANGUAGES.filter((l) => l !== BASE_LANGUAGE);

/** Path prefix of a language on the site: '' for English, '/ja' for Japanese. */
export function localePrefix(language: Language) {
  return language === BASE_LANGUAGE ? '' : `/${language}`;
}

/** "/ja/blogs/news/x" → "/blogs/news/x": the same page whatever the language. */
export function withoutLocale(path: string) {
  const codes = TRANSLATED_LANGUAGES.join('|');
  return path.replace(new RegExp(`^/(${codes})(?=/|$)`), '') || '/';
}

/** utm_source on every link opened from a push, so Shopify credits the sale to the app. */
export const UTM_SOURCE = 'ks_app';

export type StoreVariant = { id: number; title: string; price: number; compareAtPrice: number | null; available: boolean; image: string | null };
export type StoreProduct = {
  id: number;
  handle: string;
  title: string;
  vendor: string;
  tags: string[];
  image: string | null;
  variants: StoreVariant[];
};

type RawVariant = {
  id: number;
  title: string;
  price: number;
  compare_at_price: number | null;
  available: boolean;
  featured_image: { src: string } | null;
};

/** Absolute CDN URL, resized: Android shows the picture at most ~1000 px wide. */
export function imageUrl(src: string | null | undefined, width = 1000): string | null {
  if (!src) return null;
  const absolute = src.startsWith('//') ? `https:${src}` : src;
  return `${absolute}${absolute.includes('?') ? '&' : '?'}width=${width}`;
}

export const SITE_URL = (process.env.SITE_URL || 'https://koolseoul.com').replace(/\/$/, '');
/** The store's myshopify domain (Admin and Storefront APIs). */
export const SHOPIFY_STORE = process.env.SHOPIFY_STORE || '57241d-3.myshopify.com';
const API_VERSION = process.env.SHOPIFY_API_VERSION ?? '2026-07';
/** A hung Shopify call would stall the only worker (and hold its database transaction). */
export const TIMEOUT_MS = 15_000;

// ---- Pace of the product pages -----------------------------------------------------------------------------
// The shop refuses a burst of requests ("HTTP 429, too many requests"): a bulk edit in the admin sends hundreds of
// webhooks at once, and each one reads its product. So: one request at a time with a gap, and after a refusal nobody
// asks again before the pause is over.
const GAP_MS = Number(process.env.STOREFRONT_GAP_MS ?? 500);
const FIRST_PAUSE_MS = 30_000;
const LONGEST_PAUSE_MS = 10 * 60_000;
let nextSlot = 0;
let pausedUntil = 0;
let refusals = 0;

/** The shop asked us to slow down: not an error of the product. Try again after `until`. */
export class TooManyRequests extends Error {
  constructor(readonly until: number) {
    super(`Too many requests to the shop: paused until ${new Date(until).toISOString()}`);
  }
}

/** Until when the shop's product pages must be left alone (0 or a past time: no pause). */
export function storefrontPausedUntil() {
  return pausedUntil;
}

/** Retry-After: seconds, or a date. */
export function retryAfterMs(header: string | null, now = Date.now()) {
  if (!header) return 0;
  const ms = /^\d+$/.test(header.trim()) ? Number(header) * 1000 : Date.parse(header) - now;
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

async function pacedFetch(url: string) {
  const slot = Math.max(Date.now(), nextSlot);
  if (Date.now() < pausedUntil) throw new TooManyRequests(pausedUntil);
  nextSlot = slot + GAP_MS;
  if (slot > Date.now()) await new Promise((resolve) => setTimeout(resolve, slot - Date.now()));
  if (Date.now() < pausedUntil) throw new TooManyRequests(pausedUntil); // refused while this one waited
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 429) {
    const pause = Math.min(FIRST_PAUSE_MS * 2 ** refusals, LONGEST_PAUSE_MS);
    refusals++;
    pausedUntil = Date.now() + Math.max(pause, Math.min(retryAfterMs(res.headers.get('retry-after')), 3600_000));
    throw new TooManyRequests(pausedUntil);
  }
  refusals = 0;
  return res;
}

/** For tests: forget the pause and the pace. */
export function resetStorefrontPace() {
  nextSlot = pausedUntil = refusals = 0;
}

/** A translated page that cannot be read: the main language is used instead. But a refusal is passed on: the event is done again. */
export function unlessTooMany(err: unknown): null {
  if (err instanceof TooManyRequests) throw err;
  return null;
}

/** Same public endpoint as the app (/products/<handle>.js): price in cents and availability. */
export async function fetchStoreProduct(handle: string, language: Language = BASE_LANGUAGE): Promise<StoreProduct | null> {
  const res = await pacedFetch(`${SITE_URL}${localePrefix(language)}/products/${encodeURIComponent(handle)}.js`);
  if (res.status === 404) return null; // deleted or unpublished
  if (!res.ok) throw new Error(`Product ${handle}: HTTP ${res.status}`);
  const p = await res.json();
  return {
    id: p.id,
    handle: p.handle,
    title: p.title,
    vendor: p.vendor,
    tags: p.tags ?? [],
    image: imageUrl(p.featured_image),
    variants: p.variants.map((v: RawVariant) => ({
      id: v.id,
      title: v.title,
      price: v.price,
      compareAtPrice: v.compare_at_price,
      available: v.available,
      image: imageUrl(v.featured_image?.src),
    })),
  };
}

function storeHost() {
  const store = SHOPIFY_STORE.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return store.includes('.') ? store : `${store}.myshopify.com`;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

/**
 * Dev Dashboard apps (2026+): exchange client id/secret for a 24 h token, renewed 1 min early.
 * A legacy custom app's permanent token (SHOPIFY_ADMIN_TOKEN) is used as is.
 */
async function adminToken(): Promise<string> {
  if (process.env.SHOPIFY_ADMIN_TOKEN) return process.env.SHOPIFY_ADMIN_TOKEN;
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;
  const res = await fetch(`https://${storeHost()}/admin/oauth/access_token`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: process.env.SHOPIFY_CLIENT_ID!,
      client_secret: process.env.SHOPIFY_CLIENT_SECRET!,
    }),
  });
  if (!res.ok) throw new Error(`Shopify token: HTTP ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: Date.now() + (json.expires_in - 60) * 1000 };
  return cachedToken.value;
}

export async function adminGraphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://${storeHost()}/admin/api/${API_VERSION}/graphql.json`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await adminToken() },
    body: JSON.stringify({ query, variables }),
  });
  if (res.status === 401) cachedToken = null; // revoked or rotated: fetch a new one next time
  if (!res.ok) throw new Error(`Admin API: HTTP ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(`Admin API: ${JSON.stringify(json.errors)}`);
  return json.data;
}

/** inventory_levels/update only gives an inventory item: find its product handle. Scopes: read_inventory, read_products. */
export async function handleForInventoryItem(
  inventoryItemId: string,
): Promise<{ handle: string; variantId: number; tracked: boolean } | null> {
  const data = await adminGraphql<{
    inventoryItem: { tracked: boolean; variants: { nodes: { id: string; product: { handle: string } }[] } } | null;
  }>(
    `query InventoryItemProduct($id: ID!) {
      inventoryItem(id: $id) { tracked variants(first: 1) { nodes { id product { handle } } } }
    }`,
    { id: `gid://shopify/InventoryItem/${inventoryItemId}` },
  );
  const variant = data.inventoryItem?.variants.nodes[0];
  if (!variant) return null;
  return { handle: variant.product.handle, variantId: Number(variant.id.split('/').pop()), tracked: data.inventoryItem!.tracked };
}

/** Product page opened from a notification, tagged so Shopify credits the sale to that alert. */
export function productPath(handle: string, campaign: string) {
  return `/products/${handle}?utm_source=${UTM_SOURCE}&utm_medium=push&utm_campaign=${campaign}`;
}

/** Product handle for a variant barcode (search by scan). Needs the read_products scope. */
export async function lookupBarcode(code: string): Promise<string | null> {
  const data = await adminGraphql<{ productVariants: { nodes: { product: { handle: string; status: string } }[] } }>(
    `query VariantByBarcode($query: String!) {
      productVariants(first: 5, query: $query) { nodes { product { handle status } } }
    }`,
    { query: `barcode:${code}` },
  );
  return data.productVariants.nodes.find((v) => v.product.status === 'ACTIVE')?.product.handle ?? null;
}

/** Shopify Admin access is configured (Dev Dashboard app, or an older admin token). */
export function hasAdminAccess() {
  return Boolean(process.env.SHOPIFY_ADMIN_TOKEN || (process.env.SHOPIFY_CLIENT_ID && process.env.SHOPIFY_CLIENT_SECRET));
}
