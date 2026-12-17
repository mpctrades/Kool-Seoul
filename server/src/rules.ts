/** What the customer was last told about one wishlist item, and their per-product settings. */
export type TrackedItem = {
  priceAdded: number;
  lastPrice: number;
  lastAvailable: boolean;
  alertBackInStock: boolean;
  alertPriceDrop: boolean;
  /** "Tell me under $25" (cents), or null. */
  targetPrice?: number | null;
  targetNotified?: boolean;
  /** Price of the last price-drop alert: the next one needs a new real drop. */
  lastNotifiedPrice?: number | null;
  lastPreorder?: boolean;
  lowStockNotified?: boolean;
  knownVariantIds?: number[];
  lastNewVariantAt?: Date | null;
  lastOnSale?: boolean;
};

/** The product now, from a Shopify event. */
export type ProductNow = {
  price: number;
  available: boolean;
  preorder?: boolean;
  /** Variants for sale now (to spot a new shade / version). */
  variantIds?: number[];
  /** Units left of the customer's variant, only when Shopify tracks its stock. */
  stockLeft?: number | null;
  onSale?: boolean;
};

export type Alert =
  | { kind: 'back_in_stock' }
  | { kind: 'preorder_arrived' }
  | { kind: 'price_drop'; percent: number; oldPrice: number }
  | { kind: 'target_price'; target: number }
  | { kind: 'almost_sold_out'; left: number }
  | { kind: 'new_variant'; count: number };

/** Brief rule: a drop only counts from 5% below the price when added, and each new alert needs another 5%. */
export const MIN_DROP_PERCENT = 5;
/** "Almost sold out" from this many units left. */
export const LOW_STOCK = 3;
/** "New shade available" at most once per product in this many days. */
export const NEW_VARIANT_DAYS = 30;

export function dropPercent(priceAdded: number, price: number) {
  if (price >= priceAdded) return 0;
  return Math.round(((priceAdded - price) / priceAdded) * 100);
}

/** State saved after the event, so each change is told once. */
export type NextState = {
  lastNotifiedPrice: number | null;
  targetNotified: boolean;
  lowStockNotified: boolean;
  lastPreorder: boolean;
  knownVariantIds: number[];
  lastNewVariantAt: Date | null;
  /** True when the product just went on sale (a brand promotion may start). */
  wentOnSale: boolean;
};

/**
 * Alerts for one wishlist item when the store changes. Compared with what the customer was
 * last told, so each change notifies once. Per-product settings (back in stock, price drop,
 * target price) are applied here; the family switches are applied by the caller.
 */
export function alertsFor(item: TrackedItem, now: ProductNow, at = new Date()): { alerts: Alert[]; next: NextState } {
  const alerts: Alert[] = [];
  const next: NextState = {
    lastNotifiedPrice: item.lastNotifiedPrice ?? null,
    targetNotified: item.targetNotified ?? false,
    lowStockNotified: item.lowStockNotified ?? false,
    lastPreorder: now.preorder ?? item.lastPreorder ?? false,
    knownVariantIds: item.knownVariantIds ?? [],
    lastNewVariantAt: item.lastNewVariantAt ?? null,
    wentOnSale: Boolean(now.onSale && !item.lastOnSale),
  };

  // Pre-order → available replaces "back in stock": the same news, told once.
  const arrived = Boolean(item.lastPreorder && now.preorder === false && now.available);
  if (arrived && item.alertBackInStock) alerts.push({ kind: 'preorder_arrived' });
  else if (item.alertBackInStock && !item.lastAvailable && now.available) alerts.push({ kind: 'back_in_stock' });

  // Price: the customer's own target first (more precise), else a real drop.
  const percent = dropPercent(item.priceAdded, now.price);
  // No longer a drop (promotion over): the next drop will be told again.
  if (percent < MIN_DROP_PERCENT) next.lastNotifiedPrice = null;
  if (item.targetPrice != null && now.price > item.targetPrice) next.targetNotified = false;
  if (item.alertPriceDrop && now.available) {
    if (item.targetPrice != null && now.price <= item.targetPrice && !next.targetNotified) {
      alerts.push({ kind: 'target_price', target: item.targetPrice });
      next.targetNotified = true;
      next.lastNotifiedPrice = now.price;
    } else {
      // Once per drop, not for every cent: after an alert, only a further 5% counts.
      const furtherDrop = next.lastNotifiedPrice == null || dropPercent(next.lastNotifiedPrice, now.price) >= MIN_DROP_PERCENT;
      if (percent >= MIN_DROP_PERCENT && furtherDrop) {
        alerts.push({ kind: 'price_drop', percent, oldPrice: item.priceAdded });
        next.lastNotifiedPrice = now.price;
      }
    }
  }

  // Almost sold out: only when Shopify tracks the stock; again only after a restock.
  if (now.stockLeft != null) {
    if (now.stockLeft > LOW_STOCK) next.lowStockNotified = false;
    else if (now.stockLeft > 0 && !next.lowStockNotified) {
      alerts.push({ kind: 'almost_sold_out', left: now.stockLeft });
      next.lowStockNotified = true;
    }
  }

  // New shade / version: variants that were not there before (the first event only records them).
  if (now.variantIds) {
    const known = new Set(item.knownVariantIds ?? []);
    const added = now.variantIds.filter((id) => !known.has(id));
    const recent = item.lastNewVariantAt && at.getTime() - item.lastNewVariantAt.getTime() < NEW_VARIANT_DAYS * 86400_000;
    if (known.size > 0 && added.length > 0 && !recent) {
      alerts.push({ kind: 'new_variant', count: added.length });
      next.lastNewVariantAt = at;
    }
    next.knownVariantIds = [...new Set([...(item.knownVariantIds ?? []), ...now.variantIds])];
  }

  return { alerts, next };
}

/** Small restock: how many waiting customers are told at once (the longest-waiting first). */
export function restockFirstWave(waiting: number, unitsLeft: number | null | undefined) {
  if (unitsLeft == null) return waiting; // stock not known: everyone
  return Math.min(waiting, Math.max(1, unitsLeft * 2));
}
