import type { FastifyBaseLogger } from 'fastify';
import type pg from 'pg';

import { pool } from './db';
import { STORE_NEWS_EVERY_UPDATE } from './ground-rules';
import { isBestSeller } from './kpop';
import { storeNewsMessage, type NewsItem, type NewsKind } from './messages';
import { DEFAULT_PREFS } from './preferences';
import {
  BASE_LANGUAGE, fetchStoreProduct, LANGUAGES, localePrefix, productPath, SITE_URL, TIMEOUT_MS, TRANSLATED_LANGUAGES, unlessTooMany,
  UTM_SOURCE, withoutLocale, type Language, type StoreProduct,
} from './shopify';

/**
 * Website news for every customer who said yes to "new arrivals and deals" (the promotions switch):
 * a new product, a product marked down, a best seller back in stock, a new blog post.
 * Each is told once. News of the same kind found within a few minutes is told together
 * ("12 new arrivals"), so a batch added in the admin is one message, not twelve.
 */

/** The blog whose new posts are told ("news" is Shopify's default blog). */
const BLOG = process.env.STORE_BLOG_HANDLE || 'news';

/** News waits this long for others of its kind (a product batch), then goes. STORE_NEWS_GROUP_MINUTES=1440: once a day. */
export const NEWS_GROUP_MINUTES = Number(process.env.STORE_NEWS_GROUP_MINUTES ?? (STORE_NEWS_EVERY_UPDATE ? 10 : 1440));
/** Only products and posts published this recently are "new" (an old product edited is not). */
const NEW_DAYS = 3;
const BLOG_CHECK_MINUTES = 10;

/** Website page for a batch of news of one kind. */
const GROUP_PATH: Record<NewsKind, string> = {
  new_arrival: process.env.STORE_NEW_ARRIVALS_PATH || '/collections/new-product',
  store_sale: process.env.STORE_SALE_PATH || '/collections/skincare-sales',
  store_restock: process.env.STORE_BEST_SELLERS_PATH || '/collections/best-selling-products',
  store_article: `/blogs/${BLOG}`,
  store_event: process.env.STORE_SALE_PATH || '/collections/skincare-sales',
};

function withCampaign(path: string, kind: NewsKind) {
  return `${path}${path.includes('?') ? '&' : '?'}utm_source=${UTM_SOURCE}&utm_medium=push&utm_campaign=${kind}`;
}

function recent(date: string | null | undefined, days = NEW_DAYS) {
  const t = date ? Date.parse(date) : NaN;
  return !Number.isNaN(t) && t <= Date.now() + 60_000 && Date.now() - t < days * 86_400_000;
}

const today = () => new Date().toISOString().slice(0, 10);

/** Product title in each language (English when a translation can't be read; Japanese from the site's /ja pages). */
async function productTitles(product: StoreProduct) {
  const titles: Record<string, string> = { [BASE_LANGUAGE]: product.title };
  for (const language of TRANSLATED_LANGUAGES) {
    titles[language] = (await fetchStoreProduct(product.handle, language).catch(unlessTooMany))?.title ?? product.title;
  }
  return titles;
}

/** The cheapest marked-down variant for sale: its price and its crossed-out price. */
function saleOf(product: StoreProduct) {
  const marked = product.variants.filter((v) => v.available && v.compareAtPrice != null && v.compareAtPrice > v.price);
  if (marked.length === 0) return null;
  const v = marked.reduce((a, b) => (b.price < a.price ? b : a));
  return { price: v.price, oldPrice: v.compareAtPrice! };
}

export type ProductChange = { newArrival: boolean; sale: boolean; restock: boolean };

/**
 * Pure: what is news about a product, given how it was last seen (null: never seen before).
 * A product seen for the first time is only "new" if just published, never "on sale" or
 * "back in stock" (the first webhook after this goes live would otherwise tell the whole shop).
 */
export function productChange(
  before: { available: boolean; onSale: boolean } | null,
  after: { available: boolean; onSale: boolean; bestSeller: boolean; publishedAt: string | null | undefined },
): ProductChange {
  const newArrival = after.available && recent(after.publishedAt);
  return {
    newArrival,
    sale: !newArrival && before !== null && !before.onSale && after.onSale,
    restock: !newArrival && before !== null && !before.available && after.available && after.bestSeller,
  };
}

/**
 * Called for every product webhook (inside the event's transaction): records news about the product.
 * publishedAt comes from products/create and products/update (inventory updates don't carry it).
 * `late`: the webhook is old; how the product is now is recorded, but it is not told as news.
 */
export async function recordProductNews(client: pg.PoolClient, product: StoreProduct, publishedAt: string | null | undefined, late = false) {
  const available = product.variants.some((v) => v.available);
  const sale = saleOf(product);
  const { rows: [before] } = await client.query<{ available: boolean; on_sale: boolean }>(
    'SELECT available, on_sale FROM store_products WHERE product_id = $1 FOR UPDATE',
    [product.id],
  );
  await client.query(
    `INSERT INTO store_products (product_id, available, on_sale) VALUES ($1, $2, $3)
     ON CONFLICT (product_id) DO UPDATE SET available = $2, on_sale = $3, updated_at = now()`,
    [product.id, available, sale !== null],
  );
  if (late) return;
  const change = productChange(before ? { available: before.available, onSale: before.on_sale } : null, {
    available, onSale: sale !== null, bestSeller: isBestSeller(product), publishedAt,
  });
  // New arrivals are told once ever; a sale or a restock at most once a day per product.
  const news: { kind: NewsKind; ref: string }[] = [
    ...(change.newArrival ? [{ kind: 'new_arrival' as const, ref: String(product.id) }] : []),
    ...(change.sale ? [{ kind: 'store_sale' as const, ref: `${product.id}:${today()}` }] : []),
    ...(change.restock ? [{ kind: 'store_restock' as const, ref: `${product.id}:${today()}` }] : []),
  ];
  if (news.length === 0) return;
  const { rows: known } = await client.query<{ kind: string; ref: string }>(
    'SELECT kind, ref FROM store_news WHERE (kind, ref) IN (SELECT * FROM unnest($1::text[], $2::text[]))',
    [news.map((n) => n.kind), news.map((n) => n.ref)],
  );
  const fresh = news.filter((n) => !known.some((k) => k.kind === n.kind && k.ref === n.ref));
  if (fresh.length === 0) return;
  const title = await productTitles(product);
  for (const n of fresh) {
    await client.query(
      `INSERT INTO store_news (kind, ref, product_id, handle, path, title, image) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (kind, ref) DO NOTHING`,
      [n.kind, n.ref, product.id, product.handle, productPath(product.handle, n.kind), title, product.image],
    );
  }
}

type Article = { path: string; title: string; publishedAt: string | null };

function decodeXml(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&')
    .trim();
}

/** Pure: the posts of a Shopify blog Atom feed, their path without the language prefix. */
export function parseAtom(xml: string): Article[] {
  const out: Article[] = [];
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const href = /<link[^>]*rel="alternate"[^>]*href="([^"]+)"/.exec(entry!)?.[1];
    const title = /<title>([\s\S]*?)<\/title>/.exec(entry!)?.[1];
    if (!href || !title) continue;
    const path = withoutLocale(new URL(decodeXml(href)).pathname);
    out.push({ path, title: decodeXml(title), publishedAt: /<published>([^<]+)<\/published>/.exec(entry!)?.[1] ?? null });
  }
  return out;
}

async function fetchArticles(language: Language) {
  const res = await fetch(`${SITE_URL}${localePrefix(language)}/blogs/${BLOG}.atom`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Blog feed ${language}: HTTP ${res.status}`);
  return parseAtom(await res.text());
}

let lastBlogCheck = 0;

/** Every 10 minutes: new posts on the blog. The very first check only records what is there. */
export async function checkBlog(log: FastifyBaseLogger) {
  if (Date.now() - lastBlogCheck < BLOG_CHECK_MINUTES * 60_000) return;
  lastBlogCheck = Date.now();
  try {
    const articles = await fetchArticles(BASE_LANGUAGE);
    const count = (await pool.query<{ count: number }>('SELECT count(*)::int AS count FROM store_articles')).rows[0]?.count ?? 0;
    const { rows: known } = await pool.query<{ url: string }>('SELECT url FROM store_articles WHERE url = ANY($1)', [articles.map((a) => a.path)]);
    const fresh = articles.filter((a) => !known.some((k) => k.url === a.path));
    if (fresh.length === 0) return;
    const announce = count > 0 ? fresh.filter((a) => recent(a.publishedAt)) : [];
    const translated = new Map<Language, Article[]>();
    for (const language of announce.length > 0 ? TRANSLATED_LANGUAGES : []) {
      translated.set(language, await fetchArticles(language).catch(() => []));
    }
    for (const a of fresh) {
      await pool.query('INSERT INTO store_articles (url, published_at) VALUES ($1, $2) ON CONFLICT DO NOTHING', [a.path, a.publishedAt]);
      if (!announce.includes(a)) continue;
      const title: Record<string, string> = { [BASE_LANGUAGE]: a.title };
      for (const [language, list] of translated) title[language] = list.find((t) => t.path === a.path)?.title ?? a.title;
      await pool.query(
        `INSERT INTO store_news (kind, ref, path, title) VALUES ('store_article', $1, $2, $3) ON CONFLICT (kind, ref) DO NOTHING`,
        [a.path, withCampaign(a.path, 'store_article'), title],
      );
    }
    log.info({ known: count, fresh: fresh.length, announced: announce.length }, 'Blog checked');
  } catch (err) {
    log.warn({ err }, 'Blog check failed');
  }
}

/**
 * Words that make an announcement-bar message an offer (not "free shipping over $50" or opening
 * hours): a percentage off, a code, or a sale event, in English and Japanese.
 */
const OFFER = /(−|-)\s?\d{1,2}\s?%|\d{1,2}\s?%\s?(off|オフ|割引)|black\s?friday|cyber\s?monday|\bsale\b|\bpromo|\bdeals?\b|singles'? day|セール|割引|ブラックフライデー|サイバーマンデー|クーポン/i;
/** A discount code ("code BLACKFRIDAY", "Code: WELCOME10", "コード：WELCOME10"), not "zip code". Case matters. */
const DISCOUNT_CODE = /(\b[Cc]ode|コード)\s?[:：]?\s?[A-Z0-9]{4,}\b/;
/** A sale on the bar is told again only after this long (the same offer for days is one message). */
const EVENT_REPEAT_DAYS = 14;

export type Announcement = { path: string; text: string };

function textOf(html: string) {
  return decodeXml(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/**
 * Pure: the offers on the website's announcement bar (theme section "announcement-bar"), with
 * the page each one links to (language prefix removed). A link's aria-label is preferred: the
 * visible text may hold a countdown or a short and a long version of the same words.
 */
export function parseAnnouncements(html: string): Announcement[] {
  const start = html.indexOf('id="shopify-section-announcement-bar"');
  if (start < 0) return [];
  const end = html.indexOf('</section>', start);
  const section = html
    .slice(start, end < 0 ? undefined : end)
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ');
  const out: Announcement[] = [];
  for (const [, attrs, inner] of section.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = /\bhref="([^"]+)"/.exec(attrs!)?.[1];
    const label = /\baria-label="([^"]+)"/.exec(attrs!)?.[1];
    const text = label ? decodeXml(label) : textOf(inner!);
    if (!href || !text || !(OFFER.test(text) || DISCOUNT_CODE.test(text))) continue;
    let path: string;
    try {
      path = withoutLocale(new URL(decodeXml(href), SITE_URL).pathname);
    } catch {
      continue;
    }
    if (!out.some((a) => a.path === path)) out.push({ path, text: text.slice(0, 160) });
  }
  return out;
}

async function fetchAnnouncements(language: Language) {
  const res = await fetch(`${SITE_URL}${localePrefix(language)}/`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Home page ${language}: HTTP ${res.status}`);
  return parseAnnouncements(await res.text());
}

let lastBannerCheck = 0;

/**
 * Every 10 minutes: a new offer on the website's announcement bar (Black Friday, a code for
 * everything…). Discount codes change no product price, so the product webhooks never see them:
 * the bar is where the shop says so. One message per offer page, again only after
 * EVENT_REPEAT_DAYS; the words come from the bar in each language.
 */
export async function checkBanner(log: FastifyBaseLogger) {
  if (Date.now() - lastBannerCheck < BLOG_CHECK_MINUTES * 60_000) return;
  lastBannerCheck = Date.now();
  try {
    const offers = await fetchAnnouncements(BASE_LANGUAGE);
    if (offers.length === 0) return;
    const { rows: told } = await pool.query<{ path: string }>(
      `SELECT path FROM store_news WHERE kind = 'store_event' AND created_at > now() - make_interval(days => $1)`,
      [EVENT_REPEAT_DAYS],
    );
    const fresh = offers.filter((o) => !told.some((t) => t.path.split('?')[0] === o.path));
    if (fresh.length === 0) return;
    const translated = new Map<Language, Announcement[]>();
    for (const language of TRANSLATED_LANGUAGES) translated.set(language, await fetchAnnouncements(language).catch(() => []));
    for (const o of fresh) {
      const title: Record<string, string> = { [BASE_LANGUAGE]: o.text };
      for (const [language, list] of translated) title[language] = list.find((t) => t.path === o.path)?.text ?? o.text;
      await pool.query(
        `INSERT INTO store_news (kind, ref, path, title) VALUES ('store_event', $1, $2, $3) ON CONFLICT (kind, ref) DO NOTHING`,
        [`${o.path}:${today()}`, withCampaign(o.path, 'store_event'), title],
      );
    }
    log.info({ offers: offers.length, announced: fresh.length }, 'Announcement bar checked');
  } catch (err) {
    log.warn({ err }, 'Announcement bar check failed');
  }
}

type NewsRow = { id: number; kind: NewsKind; product_id: string | null; handle: string | null; path: string; title: Record<string, string>; image: string | null };

/** Still true now? A product deleted, sold out again or no longer reduced during the wait is dropped. */
async function stillTrue(n: NewsRow) {
  if (!n.handle) return { ok: true as const };
  const product = await fetchStoreProduct(n.handle).catch(() => undefined);
  if (product === undefined) return { ok: true as const }; // shop unreachable: tell it anyway
  if (!product || !product.variants.some((v) => v.available)) return { ok: false as const };
  if (n.kind === 'store_sale') {
    const sale = saleOf(product);
    return sale ? { ok: true as const, ...sale } : { ok: false as const };
  }
  return { ok: true as const };
}

/**
 * Each worker run: news that waited long enough is queued as one notification per customer
 * (per kind: one item, or the batch), in their language. Sending follows src/push.ts
 * (do not disturb, master switch, no push token).
 */
export async function queueStoreNews(log: FastifyBaseLogger) {
  const { rows: ready } = await pool.query<{ kind: NewsKind }>(
    `SELECT kind FROM store_news WHERE announced_at IS NULL GROUP BY kind
     HAVING min(created_at) <= now() - make_interval(mins => $1)`,
    [NEWS_GROUP_MINUTES],
  );
  for (const { kind } of ready) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<NewsRow>(
        `UPDATE store_news SET announced_at = now() WHERE id IN (
           SELECT id FROM store_news WHERE kind = $1 AND announced_at IS NULL ORDER BY created_at FOR UPDATE SKIP LOCKED)
         RETURNING id, kind, product_id, handle, path, title, image`,
        [kind],
      );
      const items: (NewsRow & { price?: number; oldPrice?: number })[] = [];
      for (const n of rows.sort((a, b) => a.id - b.id)) {
        const check = await stillTrue(n);
        if (check.ok) items.push({ ...n, ...('price' in check && { price: check.price, oldPrice: check.oldPrice }) });
      }
      if (items.length > 0) await fanOut(client, kind, items);
      await client.query('COMMIT');
      log.info({ kind, found: rows.length, told: items.length }, 'Website news queued');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      log.error({ err, kind }, 'Website news failed');
    } finally {
      client.release();
    }
  }
}

async function fanOut(client: pg.PoolClient, kind: NewsKind, items: (NewsRow & { price?: number; oldPrice?: number })[]) {
  const single = items.length === 1 ? items[0]! : null;
  const productId = single?.product_id ?? null;
  const path = single ? single.path : withCampaign(GROUP_PATH[kind], kind);
  const image = items.find((i) => i.image)?.image ?? null;
  const data = { type: kind, family: 'deals', path, ...(productId && { productId: Number(productId) }) };
  const reason = { rule: kind, news: items.map((i) => i.id), setting: 'promotions' };
  for (const language of LANGUAGES) {
    const newsItems: NewsItem[] = items.map((i) => ({ title: i.title[language] ?? i.title[BASE_LANGUAGE] ?? Object.values(i.title)[0] ?? '', price: i.price, oldPrice: i.oldPrice }));
    const { title, body } = storeNewsMessage(kind, newsItems, language);
    // Everyone who said yes, in this language. Not twice about one product: a customer just told
    // about it by their own wishlist alert (back in stock, price drop) doesn't get this one too.
    await client.query(
      `INSERT INTO notifications (device_id, product_id, kind, title, body, image, data, reason)
       SELECT d.id, $1, $2, $3, $4, $5, $6, $7 FROM devices d
       WHERE d.language = $8 AND COALESCE((d.alert_prefs->>'promotions')::boolean, $9)
         AND ($1::bigint IS NULL OR NOT EXISTS (
           SELECT 1 FROM notifications n WHERE n.device_id = d.id AND n.product_id = $1 AND n.created_at > now() - interval '1 day'))`,
      [productId, kind, title, body, image, data, reason, language, DEFAULT_PREFS.promotions],
    );
  }
}
