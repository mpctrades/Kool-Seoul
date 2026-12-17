/** Alert settings, one switch per family. Same keys as the app (src/lib/notifications.tsx). */
export const DEFAULT_PREFS = {
  backInStock: true,
  priceDrop: true,
  almostSoldOut: false,
  newVariants: true,
  wishlistReminder: true,
  kpopReleases: true,
  kpopConcerts: true,
  orderTracking: true,
  cartReminder: true,
  // "New arrivals & deals" (website news, promotions): off by default, the customer turns it on.
  // PROMOTIONS_DEFAULT=1 makes it on for customers who never chose.
  promotions: process.env.PROMOTIONS_DEFAULT === '1',
  quietHours: true,
};

export type Prefs = Record<keyof typeof DEFAULT_PREFS, boolean>;
export const PREF_KEYS = Object.keys(DEFAULT_PREFS) as (keyof Prefs)[];

export type Kind =
  | 'back_in_stock'
  | 'price_drop'
  | 'almost_sold_out'
  | 'kpop_release'
  | 'kpop_concert'
  | 'order_update'
  | 'promotion'
  | 'cart_reminder'
  | 'kpop_preorder'
  | 'kpop_concert_reminder'
  | 'target_price'
  | 'preorder_arrived'
  | 'new_variant'
  | 'brand_promotion'
  | 'wishlist_reminder'
  | 'kpop_preorder_last_day'
  | 'kpop_group_restock'
  | 'preorder_shipped'
  // Website news for everyone who said yes to new arrivals and deals (src/store-news.ts).
  | 'new_arrival'
  | 'store_sale'
  | 'store_restock'
  | 'store_article'
  // A shop-wide offer on the website's announcement bar (Black Friday, a code for everything…).
  | 'store_event';

const PREF_FOR_KIND: Record<Kind, keyof Prefs> = {
  back_in_stock: 'backInStock',
  price_drop: 'priceDrop',
  almost_sold_out: 'almostSoldOut',
  kpop_release: 'kpopReleases',
  kpop_concert: 'kpopConcerts',
  order_update: 'orderTracking',
  promotion: 'promotions',
  cart_reminder: 'cartReminder',
  kpop_preorder: 'kpopReleases',
  kpop_concert_reminder: 'kpopConcerts',
  // The customer's own target is a price alert; arriving pre-orders are a back-in-stock alert.
  target_price: 'priceDrop',
  preorder_arrived: 'backInStock',
  new_variant: 'newVariants',
  brand_promotion: 'promotions',
  wishlist_reminder: 'wishlistReminder',
  kpop_preorder_last_day: 'kpopReleases',
  kpop_group_restock: 'kpopReleases',
  preorder_shipped: 'orderTracking',
  new_arrival: 'promotions',
  store_sale: 'promotions',
  store_restock: 'promotions',
  store_article: 'promotions',
  store_event: 'promotions',
};

/** Notification centre filter (All · Wishlist · K-pop · Orders · Deals). */
export const FAMILY_FOR_KIND: Record<Kind, 'wishlist' | 'kpop' | 'orders' | 'deals'> = {
  back_in_stock: 'wishlist',
  price_drop: 'wishlist',
  almost_sold_out: 'wishlist',
  kpop_release: 'kpop',
  kpop_concert: 'kpop',
  order_update: 'orders',
  promotion: 'deals',
  cart_reminder: 'orders',
  kpop_preorder: 'kpop',
  kpop_concert_reminder: 'kpop',
  target_price: 'wishlist',
  preorder_arrived: 'wishlist',
  new_variant: 'wishlist',
  brand_promotion: 'deals',
  wishlist_reminder: 'wishlist',
  kpop_preorder_last_day: 'kpop',
  kpop_group_restock: 'kpop',
  preorder_shipped: 'orders',
  new_arrival: 'deals',
  store_sale: 'deals',
  store_restock: 'deals',
  store_article: 'deals',
  store_event: 'deals',
};

/** Stored choices on top of the defaults (unknown keys ignored). */
export function prefsOf(stored: Partial<Prefs> | null | undefined): Prefs {
  const prefs = { ...DEFAULT_PREFS };
  for (const key of PREF_KEYS) if (typeof stored?.[key] === 'boolean') prefs[key] = stored[key];
  return prefs;
}

/** Whether this kind of notification may be created at all for the device. */
export function allows(stored: Partial<Prefs> | null | undefined, kind: Kind) {
  return prefsOf(stored)[PREF_FOR_KIND[kind]];
}

/** "Do not disturb": pushes wait from 22:00 to 08:00 in the phone's time zone. */
export const QUIET_HOURS = { from: 22, to: 8 };
/** Used only when the phone did not send its time zone (the app normally does). */
export const DEFAULT_TIMEZONE = process.env.DEFAULT_TIMEZONE || 'America/New_York';

export function isValidTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
