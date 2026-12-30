import type { FastifyBaseLogger } from 'fastify';

import { artistAlertsOf, isMerch, switchForNewProduct } from './artist-alerts';
import { parseCalendarPage, type WebConcert } from './calendar-page';
import { LOCKS, pool, withLock } from './db';
import { heartbeat } from './monitoring';
import { isEurope, reminderLeadDays, REMINDER_LEAD_DAYS } from './delivery';
import {
  concertAnnouncedMessage,
  concertReminderMessage,
  groupRestockMessage,
  kpopNewItemsMessage,
  kpopProductMessage,
  preorderLastDayMessage,
} from './messages';
import { KPOP_ENABLED } from './kpop-flag';
import { allows, DEFAULT_TIMEZONE, type Kind } from './preferences';
import {
  adminGraphql, hasAdminAccess, imageUrl, productPath, SHOPIFY_STORE, SITE_URL, TIMEOUT_MS, TRANSLATED_LANGUAGES, type Language,
} from './shopify';

export { KPOP_ENABLED };

const KPOP_COLLECTION = process.env.KPOP_COLLECTION || 'k-pop';
/** Shopify metaobject type for concerts added by hand (npm run setup-metaobjects creates it). */
export const CONCERT_TYPE = process.env.KPOP_CONCERT_TYPE || 'ks_concert';
/** The shop's own day (pre-order closing dates): Seoul. */
export const SHOP_TIMEZONE = process.env.SHOP_TIMEZONE || 'Asia/Seoul';
/** Only products published recently are news: an old product added to the collection is not. */
const NEW_FOR_DAYS = 14;

/**
 * Spaces and punctuation that do not make another group: "Son Tae-jin", "SON TAE JIN", "Girls' Generation",
 * "K-POP DEMON HUNTERS" / "KPop Demon Hunters" were each split in two or three groups. The same list is in
 * migrations/013_group_key_spacing.sql (Postgres would drop Korean letters with a "letters only" class).
 */
const KEY_NOISE = /[\s.\-_'’‘`"()[\]/,:;!?·•*~+]/g;

/** A group is the product's vendor, whatever its capitals, spaces and punctuation. */
export function groupKey(vendor: string) {
  const upper = vendor.trim().toUpperCase();
  return upper.replace(KEY_NOISE, '') || upper;
}

export function isLightstick(title: string) {
  return /light\s*-?\s*stick/i.test(title);
}

/** A best-seller of a group: its lightsticks above all, or a product tagged "best-seller". */
export function isBestSeller(p: { tags: string[]; title: string }) {
  return isLightstick(p.title) || p.tags.some((t) => /^best-?sellers?$/i.test(t));
}

/** Pre-order closing date from the tag "preorder-end:YYYY-MM-DD" (the last day to pre-order). */
export function preorderEnd(tags: string[]): string | null {
  for (const t of tags) {
    const m = /^preorder-end:(\d{4}-\d{2}-\d{2})$/i.exec(t.trim());
    if (m && !Number.isNaN(Date.parse(m[1]!))) return m[1]!;
  }
  return null;
}

export function isPreorder(p: { tags: string[]; title: string }) {
  return p.tags.some((t) => /^pre-?order$/i.test(t)) || /pre-?order|予約/i.test(p.title);
}

/** Product as read from the Storefront API (same fields the public JSON had). */
type RawProduct = {
  id: number;
  handle: string;
  title: string;
  vendor: string;
  product_type: string;
  tags: string[];
  published_at: string | null;
  image: string | null;
  price: number; // cents, in `currency`
  currency: string;
  available: boolean;
  titles?: Partial<Record<Language, string>>;
};

type StorefrontProduct = {
  id: string;
  handle: string;
  title: string;
  vendor: string;
  productType: string;
  tags: string[];
  publishedAt: string | null;
  availableForSale: boolean;
  featuredImage: { url: string } | null;
  priceRange: { minVariantPrice: { amount: string; currencyCode: string } };
};

const STORE = SHOPIFY_STORE.replace(/^https?:\/\//, '').replace(/\/$/, '');
const API_VERSION = process.env.SHOPIFY_API_VERSION ?? '2026-07';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One page of the K-pop collection from the Storefront API, used without a token (public product data).
 * The storefront's /products.json is throttled per IP and blocks a server that reads it often.
 */
async function fetchCatalogPage(after: string | null): Promise<{ products: RawProduct[]; next: string | null }> {
  const query = `query KpopCatalog($handle: String!, $after: String) {
    collection(handle: $handle) {
      products(first: 250, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { id handle title vendor productType tags publishedAt availableForSale featuredImage { url } priceRange { minVariantPrice { amount currencyCode } } }
      }
    }
  }`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://${STORE}/api/${API_VERSION}/graphql.json`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { handle: KPOP_COLLECTION, after } }),
    });
    if (res.status === 429 && attempt < 5) {
      await sleep(Number(res.headers.get('retry-after')) * 1000 || 10_000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`K-pop catalog: HTTP ${res.status}`);
    const body = await res.json();
    if (body.errors) throw new Error(`K-pop catalog: ${JSON.stringify(body.errors).slice(0, 300)}`);
    const page = body.data.collection?.products;
    if (!page) return { products: [], next: null };
    return {
      products: page.nodes.map((p: StorefrontProduct) => ({
        id: Number(p.id.split('/').pop()),
        handle: p.handle,
        title: p.title,
        vendor: p.vendor,
        product_type: p.productType,
        tags: p.tags,
        published_at: p.publishedAt,
        image: p.featuredImage?.url ?? null,
        price: Math.round(Number(p.priceRange.minVariantPrice.amount) * 100),
        currency: p.priceRange.minVariantPrice.currencyCode,
        available: p.availableForSale,
      })),
      next: page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null,
    };
  }
}

/**
 * Reads the whole K-pop collection (Storefront API), stores it, and alerts the
 * followers of each group about products published since the last run.
 * The very first run only records the catalog (nothing is "new" yet).
 */
let syncing: Promise<unknown> | null = null;

/**
 * One sync at a time (timer, products/create webhook, npm run kpop-sync): two overlapping runs would
 * each see the same products as new and send the release push twice.
 */
export async function syncKpopCatalog(log: FastifyBaseLogger) {
  if (!KPOP_ENABLED) return;
  if (syncing) return syncing;
  syncing = withLock(LOCKS.kpopSync, () => syncKpopCatalogNow(log)).finally(() => { syncing = null; });
  return syncing;
}

async function syncKpopCatalogNow(log: FastifyBaseLogger) {
  const before = new Map(
    (await pool.query<{ handle: string; available: boolean }>('SELECT handle, available FROM kpop_products')).rows.map((r) => [r.handle, r.available]),
  );
  const firstRun = before.size === 0;
  const fresh: RawProduct[] = [];
  const restocked: RawProduct[] = [];
  let seen = 0;

  // Every page is read before anything is stored: a first run cut short would otherwise leave a half catalog, and
  // the next run would announce the other half as new.
  const catalog: RawProduct[][] = [];
  let after: string | null = null;
  for (let pages = 0; pages < 60; pages++) {
    const { products, next } = await fetchCatalogPage(after);
    catalog.push(products);
    if (!next) break;
    after = next;
  }
  for (const products of catalog) {
    for (const p of products) {
      if (!p.vendor?.trim()) continue;
      seen++;
      await pool.query(
        `INSERT INTO kpop_products (handle, product_id, group_key, vendor, title, product_type, tags, image, price, available,
           published_at, preorder_end, best_seller, currency)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (handle) DO UPDATE SET product_id = $2, group_key = $3, vendor = $4, title = $5, product_type = $6,
           tags = $7, image = $8, price = $9, available = $10, published_at = $11, preorder_end = $12, best_seller = $13, currency = $14,
           -- A new closing date may be told again.
           last_day_notified = kpop_products.last_day_notified AND kpop_products.preorder_end IS NOT DISTINCT FROM $12,
           last_seen = now()`,
        [p.handle, p.id, groupKey(p.vendor), p.vendor.trim(), p.title, p.product_type ?? '', p.tags,
          imageUrl(p.image, 600), p.price, p.available, p.published_at, preorderEnd(p.tags), isBestSeller(p), p.currency],
      );
      const recent = p.published_at && Date.now() - new Date(p.published_at).getTime() < NEW_FOR_DAYS * 86400_000;
      if (!firstRun && !before.has(p.handle) && recent) fresh.push(p);
      // Group restock: a best-seller (lightstick above all) that was sold out is back.
      if (before.get(p.handle) === false && p.available && isBestSeller(p)) restocked.push(p);
    }
  }
  // Products gone from the collection for a day (unpublished, deleted) leave the app too.
  await pool.query(`DELETE FROM kpop_products WHERE last_seen < now() - interval '1 day'`);
  // Names in the other languages (Japanese) for the group pages and the alerts (English stays if one is missing).
  const translated = await syncTranslatedTitles().catch((err) => {
    log.warn({ err }, 'K-pop translated titles not synced');
    return new Map<Language, Map<string, string>>();
  });
  for (const p of [...fresh, ...restocked]) {
    p.titles = Object.fromEntries([...translated].map(([lng, titles]) => [lng, titles.get(p.handle)]));
  }
  await syncReleaseDates().catch((err) => log.warn({ err }, 'K-pop release dates not synced'));
  if (fresh.length > 0) await alertNewProducts(fresh);
  if (restocked.length > 0) await alertGroupRestocks(restocked);
  heartbeat.kpopSyncOk = Date.now();
  heartbeat.kpopSyncError = null;
  log.info({ products: seen, fresh: fresh.length, restocked: restocked.length, firstRun }, 'K-pop catalog synced');
}

/**
 * Release dates of the pre-orders (metafield custom.release_date), the same source as the website's "D-12" badge.
 * Every page is read before anything changes, so a failed read keeps the dates already known.
 */
export async function syncReleaseDates() {
  if (!hasAdminAccess()) return;
  const handles: string[] = [];
  const dates: string[] = [];
  let after: string | null = null;
  for (let pages = 0; pages < 40; pages++) {
    const data: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: { handle: string; metafield: { value: string } | null }[] } } =
      await adminGraphql(
        `query ReleaseDates($after: String) {
          products(first: 250, after: $after, query: "tag:preorder") {
            pageInfo { hasNextPage endCursor }
            nodes { handle metafield(namespace: "custom", key: "release_date") { value } }
          }
        }`,
        { after },
      );
    for (const p of data.products.nodes) {
      const day = p.metafield?.value ?? '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) continue;
      handles.push(p.handle);
      dates.push(day);
    }
    if (!data.products.pageInfo.hasNextPage) break;
    after = data.products.pageInfo.endCursor;
  }
  await pool.query(
    `UPDATE kpop_products p SET release_date = n.day
     FROM (SELECT k.handle, t.day FROM kpop_products k LEFT JOIN unnest($1::text[], $2::date[]) AS t(handle, day) USING (handle)) n
     WHERE p.handle = n.handle AND p.release_date IS DISTINCT FROM n.day`,
    [handles, dates],
  );
}

/** The product's name in the customer's language, else the shop's main (English) one. */
export function titleIn(p: { title: string; titles?: Partial<Record<Language, string>> | null }, language: Language) {
  return p.titles?.[language] || p.title;
}

/** Handle → title in each other language of the shop (Shopify Translate & Adapt), stored in kpop_products.titles. */
async function syncTranslatedTitles() {
  const all = new Map<Language, Map<string, string>>();
  for (const language of TRANSLATED_LANGUAGES) {
    const titles = new Map<string, string>();
    let after: string | null = null;
    for (let pages = 0; pages < 60; pages++) {
      const page = await fetchTitlesPage(language, after);
      for (const [handle, title] of page.titles) titles.set(handle, title);
      await pool.query(
        `UPDATE kpop_products p SET titles = p.titles || jsonb_build_object($1::text, t.title)
         FROM unnest($2::text[], $3::text[]) AS t(handle, title) WHERE p.handle = t.handle`,
        [language, page.titles.map(([h]) => h), page.titles.map(([, t]) => t)],
      );
      if (!page.next) break;
      after = page.next;
    }
    all.set(language, titles);
  }
  return all;
}

async function fetchTitlesPage(language: Language, after: string | null): Promise<{ titles: [string, string][]; next: string | null }> {
  const query = `query KpopTitles($handle: String!, $after: String, $language: LanguageCode!) @inContext(language: $language) {
    collection(handle: $handle) {
      products(first: 250, after: $after) { pageInfo { hasNextPage endCursor } nodes { handle title } }
    }
  }`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://${STORE}/api/${API_VERSION}/graphql.json`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { handle: KPOP_COLLECTION, after, language: language.toUpperCase() } }),
    });
    if (res.status === 429 && attempt < 5) {
      await sleep(Number(res.headers.get('retry-after')) * 1000 || 10_000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`K-pop titles (${language}): HTTP ${res.status}`);
    const body = await res.json();
    if (body.errors) throw new Error(`K-pop titles (${language}): ${JSON.stringify(body.errors).slice(0, 300)}`);
    const page = body.data.collection?.products;
    if (!page) return { titles: [], next: null };
    return {
      titles: page.nodes.map((p: { handle: string; title: string }) => [p.handle, p.title]),
      next: page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null,
    };
  }
}

/** Followers of a group, with their alert settings: the general ones and those of this artist. */
async function followersOfGroup(key: string) {
  const { rows } = await pool.query(
    `SELECT d.id, d.language, d.alert_prefs, f.alerts FROM kpop_follows f JOIN devices d ON d.id = f.device_id WHERE f.group_key = $1`,
    [key],
  );
  return rows.map((r) => ({ id: r.id as string, language: r.language as Language, alert_prefs: r.alert_prefs, alerts: artistAlertsOf(r.alerts) }));
}

/**
 * One push per group and device: a single product, or a summary when several arrive together. Only the products whose
 * switch is on for this artist count. `reason.switches`: the artist switches behind the message (a push still waiting
 * is dropped when they are all switched off, see kpop-api.ts).
 */
export async function alertNewProducts(fresh: RawProduct[]) {
  const byGroup = new Map<string, RawProduct[]>();
  for (const p of fresh) byGroup.set(groupKey(p.vendor), [...(byGroup.get(groupKey(p.vendor)) ?? []), p]);

  for (const [key, products] of byGroup) {
    for (const device of await followersOfGroup(key)) {
      const wanted = products.filter((p) => device.alerts[switchForNewProduct(p)]);
      const first = wanted[0];
      if (!first) continue;
      const group = first.vendor.trim();
      const kind: Kind = wanted.some(isPreorder) ? 'kpop_preorder' : 'kpop_release';
      if (!allows(device.alert_prefs, kind)) continue;
      const language = device.language;
      const single = wanted.length === 1;
      const { title, body } = single
        ? kpopProductMessage(group, titleIn(first, language), isPreorder(first), language, isMerch(first))
        : kpopNewItemsMessage(group, wanted.length, wanted.some((p) => isLightstick(p.title)), language);
      await pool.query(
        `INSERT INTO notifications (device_id, product_id, kind, title, body, image, data, reason) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [device.id, single ? first.id : null, kind, title, body, imageUrl(first.image),
          { type: kind, group: key, path: single ? productPath(first.handle, 'kpop_release') : `app:/kpop/${encodeURIComponent(key)}` },
          { rule: kind, group: key, products: wanted.map((p) => p.handle), follows: true, switches: [...new Set(wanted.map(switchForNewProduct))] }],
      );
    }
  }
}

/** A followed group's best-seller is back: one message per product, followers only. */
export async function alertGroupRestocks(products: RawProduct[]) {
  for (const p of products) {
    for (const device of await followersOfGroup(groupKey(p.vendor))) {
      if (!device.alerts.backInStock || !allows(device.alert_prefs, 'kpop_group_restock')) continue;
      const { title, body } = groupRestockMessage(titleIn(p, device.language), device.language);
      await pool.query(
        `INSERT INTO notifications (device_id, product_id, kind, title, body, image, data, reason)
         VALUES ($1, $2, 'kpop_group_restock', $3, $4, $5, $6, $7)`,
        [device.id, p.id, title, body, imageUrl(p.image),
          { type: 'kpop_group_restock', group: groupKey(p.vendor), path: productPath(p.handle, 'kpop_group_restock') },
          { rule: 'kpop_group_restock', group: groupKey(p.vendor), product: p.handle, bestSeller: true, switches: ['backInStock'] }],
      );
    }
  }
}

/** Last day of a pre-order (tag "preorder-end:YYYY-MM-DD", in the shop's time zone): once per product, followers only. */
export async function queuePreorderLastDay() {
  if (!KPOP_ENABLED) return;
  const { rows } = await pool.query(
    `UPDATE kpop_products SET last_day_notified = true
     WHERE NOT last_day_notified AND available AND preorder_end = (now() AT TIME ZONE $1)::date
     RETURNING product_id, handle, title, titles, vendor, group_key, image,
       -- Pre-order closes at the end of that day (shop time): a later delivery would be wrong.
       ((preorder_end + 1)::timestamp AT TIME ZONE $1) AS expires_at`,
    [SHOP_TIMEZONE],
  );
  for (const p of rows) {
    for (const device of await followersOfGroup(p.group_key)) {
      if (!device.alerts.preorderLastDay || !allows(device.alert_prefs, 'kpop_preorder_last_day')) continue;
      const { title, body } = preorderLastDayMessage(p.vendor, titleIn(p, device.language), device.language);
      await pool.query(
        `INSERT INTO notifications (device_id, product_id, kind, title, body, image, data, reason)
         VALUES ($1, $2, 'kpop_preorder_last_day', $3, $4, $5, $6, $7)`,
        [device.id, p.product_id, title, body, p.image,
          { type: 'kpop_preorder_last_day', group: p.group_key, path: productPath(p.handle, 'kpop_preorder_last_day'), expiresAt: p.expires_at },
          { rule: 'kpop_preorder_last_day', group: p.group_key, product: p.handle, switches: ['preorderLastDay'] }],
      );
    }
  }
}

type MetaField = { key: string; value: string | null; reference: { handle?: string } | null };

const CALENDAR_PAGE = '/pages/kpop-calendar';

/** Same artist, day and city: the same concert, whatever the site changes in its tour name or venue. */
export function webConcertId(c: WebConcert) {
  const place = (c.c || c.cc || '').trim().toLowerCase().replace(/\s+/g, '-');
  return `web:${c.d}:${groupKey(c.a)}:${place}`;
}

/**
 * The site gives a day, not a time: noon UTC is that same day from California to Japan, so the app shows the
 * right date everywhere (the calendar keeps a concert until the end of its day).
 */
export function webConcertStart(day: string) {
  return `${day}T12:00:00Z`;
}

/** Any failure throws before the stored concerts are touched: the app keeps the last good list. */
async function syncWebsiteConcerts(log: FastifyBaseLogger): Promise<string[]> {
  const res = await fetch(`${SITE_URL}${CALENDAR_PAGE}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Kpop calendar page: HTTP ${res.status}`);
  const { concerts, unreadable } = parseCalendarPage(await res.text());
  if (unreadable > 0) log.warn({ unreadable, read: concerts.length }, 'Kpop calendar page: some concerts could not be read');
  // First import: the concerts already on the site are not news, so no "concert announced" burst; later additions are.
  const { rows } = await pool.query(`SELECT 1 FROM kpop_concerts WHERE id LIKE 'web:%' LIMIT 1`);
  const firstImport = rows.length === 0;
  const ids: string[] = [];
  for (const c of concerts) {
    const id = webConcertId(c);
    if (ids.includes(id)) continue;
    ids.push(id);
    await pool.query(
      `INSERT INTO kpop_concerts (id, group_key, artist, title, city, country, venue, starts_at, announced_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $9 THEN now() END)
       ON CONFLICT (id) DO UPDATE SET group_key = $2, artist = $3, title = $4, city = $5, country = $6, venue = $7, starts_at = $8`,
      [id, groupKey(c.a), c.a.trim(), c.t?.trim() || c.a.trim(), c.c?.trim() ?? '', c.cc?.trim() ?? '', c.v?.trim() ?? '',
        webConcertStart(c.d), firstImport],
    );
  }
  // Concerts no longer on the page go, but only when every row was read: one we cannot read may still be on.
  if (ids.length > 0 && unreadable === 0) await pool.query(`DELETE FROM kpop_concerts WHERE id LIKE 'web:%' AND NOT (id = ANY($1))`, [ids]);
  return ids;
}

/**
 * Concerts: the website's Kpop Calendar (the list the team keeps up to date) and, for concerts added by hand,
 * metaobjects of type CONCERT_TYPE (npm run setup-metaobjects creates the definition; read_metaobjects scope).
 * Each source only replaces its own concerts, so one failing does not empty the other.
 */
export async function syncConcerts(log: FastifyBaseLogger) {
  if (!KPOP_ENABLED) return;
  const web = await syncWebsiteConcerts(log).catch((err) => {
    log.warn({ err: String(err) }, 'Website concerts not synced');
    return null;
  });
  if (web) log.info({ concerts: web.length }, 'Website concerts synced');
  if (!hasAdminAccess()) return;
  const data = await adminGraphql<{ metaobjects: { nodes: { handle: string; fields: MetaField[] }[] } }>(
    `query Concerts($type: String!) {
      metaobjects(type: $type, first: 250) {
        nodes { handle fields { key value reference { ... on Product { handle } } } }
      }
    }`,
    { type: CONCERT_TYPE },
  );
  const handles: string[] = [];
  for (const node of data.metaobjects.nodes) {
    const f = Object.fromEntries(node.fields.map((x) => [x.key, x]));
    const group = f.group?.value;
    const startsAt = f.starts_at?.value;
    if (!group || !startsAt || !f.city?.value) continue;
    handles.push(node.handle);
    await pool.query(
      `INSERT INTO kpop_concerts (id, group_key, title, city, country, venue, starts_at, ticket_url, lightstick_handle)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET group_key = $2, title = $3, city = $4, country = $5, venue = $6,
         starts_at = $7, ticket_url = $8, lightstick_handle = $9`,
      [node.handle, groupKey(group), f.title?.value || group, f.city.value, f.country?.value ?? '', f.venue?.value ?? '',
        startsAt, f.ticket_url?.value || null, f.lightstick?.reference?.handle ?? null],
    );
  }
  await pool.query(`DELETE FROM kpop_concerts WHERE id NOT LIKE 'web:%' AND NOT (id = ANY($1))`, [handles]);
  log.info({ concerts: handles.length }, 'Shopify concerts synced');
}

function concertDate(startsAt: Date, language: Language, timezone: string) {
  const locale = { en: 'en-US', ja: 'ja-JP' }[language];
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: timezone }).format(startsAt);
}

/** Version 1 shows the concerts but sends no alert about them (KPOP_CONCERT_ALERTS=1 turns them on). */
const CONCERT_ALERTS = () => process.env.KPOP_CONCERT_ALERTS === '1';

/**
 * Concert announced: once per new concert in Europe, to the group's followers.
 * Reminder: once per concert and device, 30 days before, or 15 days before when delivery from Seoul
 * to the phone's country is quick (src/delivery.ts): a lightstick ordered then still arrives in time.
 */
export async function queueConcertAlerts() {
  if (!KPOP_ENABLED) return;
  const { rows: announced } = await pool.query(
    `UPDATE kpop_concerts SET announced_at = now() WHERE announced_at IS NULL AND starts_at > now() RETURNING *`,
  );
  // Off: still marked as announced, so turning alerts on later does not tell old news.
  if (!CONCERT_ALERTS()) return;
  for (const c of announced.filter((c) => isEurope(c.country))) {
    for (const device of await followersOf(c)) {
      if (!allows(device.alert_prefs, 'kpop_concert')) continue;
      const language = device.language as Language;
      const date = concertDate(c.starts_at, language, device.timezone ?? DEFAULT_TIMEZONE);
      const { title, body } = concertAnnouncedMessage(device.vendor ?? c.group_key, c.city, date, language);
      await insertConcertAlert(device, c, 'kpop_concert', title, body, { rule: 'kpop_concert', concert: c.id, country: c.country });
    }
  }

  const { rows: upcoming } = await pool.query(
    `SELECT * FROM kpop_concerts WHERE starts_at > now() AND starts_at < now() + make_interval(days => $1)`,
    [REMINDER_LEAD_DAYS.slow],
  );
  for (const c of upcoming.filter((c) => isEurope(c.country))) {
    const daysLeft = Math.ceil((new Date(c.starts_at).getTime() - Date.now()) / 86400_000);
    for (const device of await followersOf(c, true)) {
      const lead = reminderLeadDays(device.country);
      if (daysLeft > lead || !allows(device.alert_prefs, 'kpop_concert_reminder')) continue;
      const { rowCount } = await pool.query(
        'INSERT INTO concert_reminders (concert_id, device_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [c.id, device.id],
      );
      if (!rowCount) continue; // already reminded
      const { title, body } = concertReminderMessage(device.vendor ?? c.group_key, c.city, daysLeft, device.language as Language);
      await insertConcertAlert(device, c, 'kpop_concert_reminder', title, body, {
        rule: 'kpop_concert_reminder', concert: c.id, daysLeft, leadDays: lead, deviceCountry: device.country,
      });
    }
  }
}

async function followersOf(c: Record<string, any>, notRemindedOnly = false) {
  const { rows } = await pool.query(
    `SELECT d.id, d.language, d.alert_prefs, d.timezone, d.country,
       (SELECT vendor FROM kpop_products p WHERE p.group_key = $1 LIMIT 1) AS vendor,
       (SELECT image FROM kpop_products p WHERE p.handle = $2) AS lightstick_image
     FROM kpop_follows f JOIN devices d ON d.id = f.device_id
     WHERE f.group_key = $1 AND NOT ($3 AND EXISTS (SELECT 1 FROM concert_reminders r WHERE r.concert_id = $4 AND r.device_id = d.id))`,
    [c.group_key, c.lightstick_handle, notRemindedOnly, c.id],
  );
  return rows;
}

async function insertConcertAlert(
  device: Record<string, any>, c: Record<string, any>, kind: Kind, title: string, body: string, reason: Record<string, unknown>,
) {
  await pool.query(
    `INSERT INTO notifications (device_id, kind, title, body, image, data, reason) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [device.id, kind, title, body, device.lightstick_image,
      { type: kind, concert: c.id, path: `app:/concerts?focus=${encodeURIComponent(c.id)}` }, reason],
  );
}

let pendingSync: NodeJS.Timeout | null = null;

/** products/create webhook: the catalog is synced a minute later (several products often arrive together). */
export function scheduleKpopSync(log: FastifyBaseLogger) {
  if (!KPOP_ENABLED || pendingSync) return;
  pendingSync = setTimeout(() => {
    pendingSync = null;
    syncKpopCatalog(log).catch((err) => log.error({ err }, 'K-pop catalog sync failed'));
  }, 60_000);
  pendingSync.unref();
}

/** Catalog and concerts every 30 minutes. */
export function startKpopSync(log: FastifyBaseLogger, everyMs = 30 * 60_000) {
  if (!KPOP_ENABLED) {
    log.info('K-pop features off (set KPOP_ENABLED=1 to sync the K-pop collection and concerts)');
    return () => {};
  }
  const run = () => {
    syncKpopCatalog(log).catch((err) => {
      heartbeat.kpopSyncError = String(err);
      log.error({ err }, 'K-pop catalog sync failed');
    });
    syncConcerts(log).catch((err) => log.error({ err }, 'Concert sync failed'));
  };
  const timer = setInterval(run, everyMs);
  timer.unref();
  run();
  return () => clearInterval(timer);
}
