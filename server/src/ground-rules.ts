import type { Kind } from './preferences';

/**
 * Anti-spam rules applied when sending (src/push.ts). Pure functions, unit-tested.
 * Service messages (orders) are always on time and never count; commercial ones are capped.
 */
export const COMMERCIAL_PER_DAY = 2;
export const PROMOTIONS_PER_WEEK = 1;
/** Restocks within this time are told in one message. */
export const RESTOCK_GROUP_MINUTES = 60;
/** A commercial message held back by the cap is dropped once it is this old: old news is noise. */
export const COMMERCIAL_EXPIRES_HOURS = 48;

export type SendKind = Kind | 'manual';

const SERVICE: ReadonlySet<SendKind> = new Set(['order_update', 'preorder_shipped']);
const RESTOCK: ReadonlySet<SendKind> = new Set(['back_in_stock', 'preorder_arrived']);

export function isService(kind: SendKind) {
  return SERVICE.has(kind);
}

export function isRestock(kind: SendKind) {
  return RESTOCK.has(kind);
}

/** Website news (src/store-news.ts): only for customers who said yes to new arrivals and deals. */
export const STORE_NEWS: readonly SendKind[] = ['new_arrival', 'store_sale', 'store_restock', 'store_article', 'store_event'];

/**
 * The shop's choice (2026-11-18): every website update is told right away, outside the daily cap
 * and the weekly promotion, and without using them up. STORE_NEWS_EVERY_UPDATE=0 puts website
 * news back under the caps (2 a day, promotions once a week).
 */
/** Website news told at every update: at most this many a day (customer's day). */
export const NEWS_PER_DAY = 2;

export const STORE_NEWS_EVERY_UPDATE = process.env.STORE_NEWS_EVERY_UPDATE !== '0';

export function isStoreNews(kind: SendKind) {
  return STORE_NEWS.includes(kind);
}

/** Told outside the caps: service messages, and website news while every update is told. */
export function isUncapped(kind: SendKind, everyUpdate = STORE_NEWS_EVERY_UPDATE) {
  return isService(kind) || (everyUpdate && isStoreNews(kind));
}

/** Promotions: one a week at most. A manual message counts when it is a "deals" message. */
export function isPromotion(kind: SendKind, family?: string) {
  return kind === 'promotion' || kind === 'brand_promotion' || isStoreNews(kind) || (kind === 'manual' && family === 'deals');
}

/** Lower goes first when the cap is reached: a restock before a promotion. */
const PRIORITY: Record<SendKind, number> = {
  order_update: 0,
  preorder_shipped: 0,
  back_in_stock: 1,
  preorder_arrived: 1,
  kpop_group_restock: 1,
  target_price: 1,
  price_drop: 2,
  almost_sold_out: 2,
  kpop_preorder_last_day: 2,
  kpop_preorder: 3,
  kpop_release: 3,
  kpop_concert: 3,
  kpop_concert_reminder: 3,
  new_variant: 3,
  cart_reminder: 4,
  wishlist_reminder: 4,
  manual: 4,
  promotion: 5,
  brand_promotion: 5,
  store_restock: 5,
  store_sale: 5,
  new_arrival: 5,
  store_article: 5,
  store_event: 5,
};

export function priorityOf(kind: SendKind) {
  return PRIORITY[kind] ?? 4;
}

export type Candidate = { id: number; kind: SendKind; family?: string; createdAt: Date };
export type History = { commercialToday: number; promotionsThisWeek: number; newsToday?: number };

export type Decision =
  | { id: number; action: 'send' }
  | { id: number; action: 'defer' } // until the next day (customer time)
  | { id: number; action: 'skip'; reason: string };

/**
 * For one device: which pending messages go now. Highest priority first; service messages always;
 * commercial ones within the daily cap; promotions once a week; held ones expire after 48 h.
 */
export function decide(candidates: Candidate[], history: History, now = new Date(), everyUpdate = STORE_NEWS_EVERY_UPDATE): Decision[] {
  const sorted = [...candidates].sort((a, b) => priorityOf(a.kind) - priorityOf(b.kind) || a.createdAt.getTime() - b.createdAt.getTime());
  let commercial = history.commercialToday;
  let promotions = history.promotionsThisWeek;
  let news = history.newsToday ?? 0;
  const waitOrExpire = (c: Candidate, reason: string): Decision =>
    (now.getTime() - c.createdAt.getTime()) / 3600_000 >= COMMERCIAL_EXPIRES_HOURS
      ? { id: c.id, action: 'skip', reason }
      : { id: c.id, action: 'defer' };
  return sorted.map((c): Decision => {
    // Website news told at every update still has its own daily limit (no push every 10 minutes
    // during a big product import): the rest waits for the next morning.
    if (everyUpdate && isStoreNews(c.kind)) {
      if (news >= NEWS_PER_DAY) return waitOrExpire(c, 'cap: website news, too old after waiting');
      news++;
      return { id: c.id, action: 'send' };
    }
    if (isUncapped(c.kind, everyUpdate)) return { id: c.id, action: 'send' };
    const promo = isPromotion(c.kind, c.family);
    if (promo && promotions >= PROMOTIONS_PER_WEEK) return { id: c.id, action: 'skip', reason: 'cap: one promotion a week' };
    if (commercial >= COMMERCIAL_PER_DAY) {
      const ageHours = (now.getTime() - c.createdAt.getTime()) / 3600_000;
      return ageHours >= COMMERCIAL_EXPIRES_HOURS
        ? { id: c.id, action: 'skip', reason: 'cap: too old after waiting' }
        : { id: c.id, action: 'defer' };
    }
    commercial++;
    if (promo) promotions++;
    return { id: c.id, action: 'send' };
  });
}

/** Next 08:00 in the customer's time zone (cap reached: the message waits for the next day). */
export function nextMorning(timeZone: string, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    }).formatToParts(now).map((p) => [p.type, Number(p.value)]),
  );
  // The zone's offset at this moment (exact to the second: half-hour zones too).
  const localNow = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour! % 24, parts.minute!, parts.second!);
  const offset = localNow - Math.floor(now.getTime() / 1000) * 1000;
  // Local midnight today, as a UTC instant.
  const localMidnight = Date.UTC(parts.year!, parts.month! - 1, parts.day!) - offset;
  return new Date(localMidnight + (24 + 8) * 3600_000);
}

/** Start of the customer's day (the daily cap counts from local midnight). */
export function startOfLocalDay(timeZone: string, now = new Date()) {
  return new Date(nextMorning(timeZone, now).getTime() - 32 * 3600_000);
}
