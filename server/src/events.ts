import type { FastifyBaseLogger } from 'fastify';
import type pg from 'pg';

import { queueCartReminders } from './carts';
import { pool } from './db';
import { handleCustomerDataRequest, handleCustomerRedact, handleShopRedact } from './gdpr';
import { isPreorder, queueConcertAlerts, queuePreorderLastDay, scheduleKpopSync } from './kpop';
import { handleFulfillment, handleOrderCancelled, handleOrderCreated } from './orders';
import { messageFor } from './messages';
import { allows } from './preferences';
import { heartbeat, MAX_EVENT_ATTEMPTS } from './monitoring';
import { checkReceipts, sendPending } from './push';
import { checkBanner, checkBlog, queueStoreNews, recordProductNews } from './store-news';
import { purgeInactiveDevices } from './retention';
import { queueBrandPromotions, queueWishlistReminders } from './wishlist-jobs';
import { alertsFor, restockFirstWave, type Alert } from './rules';
import {
  BASE_LANGUAGE, fetchStoreProduct, handleForInventoryItem, productPath, storefrontPausedUntil, TooManyRequests, unlessTooMany,
  type Language, type StoreProduct, type StoreVariant,
} from './shopify';

/** Real errors only: "too many requests" does not count, the event waits for the end of the pause. */
const MAX_ATTEMPTS = MAX_EVENT_ATTEMPTS;
/** An older webhook (outage, long pause) still updates what we know of the product, but tells nobody: it is no longer news. */
export const LATE_HOURS = 6;
/** Webhooks that read the product's page on the shop. */
const READS_PRODUCT = ['products/create', 'products/update', 'inventory_levels/update'];
/** Alerts leave at least this often, even while hundreds of product updates wait. */
const BATCH_MS = 15_000;

type EventRow = { id: number; topic: string; payload: Record<string, unknown>; inventory_item_id: string | null; late: boolean; superseded: boolean };

/** Units left per variant, only for variants whose stock Shopify tracks. */
type Stock = Map<number, number>;

/** Which product a webhook is about, and the tracked stock it reports. */
async function productOf(event: EventRow): Promise<{ handle: string; stock: Stock } | null> {
  switch (event.topic) {
    case 'products/create':
    case 'products/update': {
      if (!event.payload.handle) return null;
      // The webhook's variants carry the stock; "inventory_management" is null when it is not tracked.
      const variants = (event.payload.variants ?? []) as { id: number; inventory_quantity?: number; inventory_management?: string | null }[];
      const stock: Stock = new Map(
        variants.filter((v) => v.inventory_management === 'shopify' && typeof v.inventory_quantity === 'number').map((v) => [v.id, v.inventory_quantity!]),
      );
      return { handle: event.payload.handle as string, stock };
    }
    case 'inventory_levels/update': {
      // Inventory item ids exceed 2^53: read as text from jsonb, never through JSON.parse.
      const item = event.inventory_item_id ? await handleForInventoryItem(event.inventory_item_id) : null;
      if (!item) return null;
      const available = event.payload.available;
      const stock: Stock = new Map(item.tracked && typeof available === 'number' ? [[item.variantId, available]] : []);
      return { handle: item.handle, stock };
    }
    default:
      return null;
  }
}

/** A small restock goes first to those who waited longest; the others get it later if it is still there. */
const LATER_WAVE_MINUTES = 30;

type Pending = { row: Record<string, any>; alert: Alert; variant: StoreVariant; reason: Record<string, unknown> };

/**
 * Compares the store with what each customer was last told, queues alerts, saves the new state.
 * Every notification keeps its reason (rule, event, before/after, settings): "why did I get this?".
 * `late`: only the new state is saved (LATE_HOURS).
 */
async function applyProduct(client: pg.PoolClient, event: { id: number; topic: string }, product: StoreProduct, stock: Stock, late: boolean) {
  const { rows } = await client.query(
    `SELECT w.*, d.language, d.alert_prefs FROM wishlist_items w JOIN devices d ON d.id = w.device_id
     WHERE w.product_id = $1 AND w.bought_at IS NULL ORDER BY w.added_at FOR UPDATE OF w`,
    [product.id],
  );
  const titles = new Map<Language, string>([[BASE_LANGUAGE, product.title]]);
  const preorder = isPreorder(product);
  const forSale = product.variants.filter((v) => v.available).map((v) => v.id);
  const now: Pending[] = [];
  const waiting: Pending[] = []; // back in stock / arrived: told in waves

  for (const row of rows) {
    const variant = product.variants.find((v) => v.id === row.variant_id) ?? product.variants[0];
    if (!variant) continue;
    const after = {
      price: variant.price,
      available: variant.available,
      preorder,
      variantIds: forSale,
      stockLeft: stock.get(variant.id) ?? null,
      onSale: variant.compareAtPrice != null && variant.compareAtPrice > variant.price,
    };
    const { alerts, next } = alertsFor(
      {
        priceAdded: row.price_added,
        lastPrice: row.last_price,
        lastAvailable: row.last_available,
        alertBackInStock: row.alert_back_in_stock,
        alertPriceDrop: row.alert_price_drop,
        targetPrice: row.target_price,
        targetNotified: row.target_notified,
        lastNotifiedPrice: row.last_notified_price,
        lastPreorder: row.last_preorder,
        lowStockNotified: row.low_stock_notified,
        knownVariantIds: row.known_variant_ids,
        lastNewVariantAt: row.last_new_variant_at,
        lastOnSale: row.last_on_sale,
      },
      after,
    );

    // Family switched off in the alert settings: nothing is created (the state below still moves on,
    // so turning it back on does not replay old changes).
    for (const alert of late ? [] : alerts.filter((a) => allows(row.alert_prefs, a.kind))) {
      const reason: Record<string, unknown> = {
        rule: alert.kind,
        event: event,
        product: { id: product.id, handle: product.handle, vendor: product.vendor },
        variant: { id: variant.id, title: variant.title },
        before: { price: row.last_price, available: row.last_available, lastNotifiedPrice: row.last_notified_price },
        after,
        settings: { backInStock: row.alert_back_in_stock, priceDrop: row.alert_price_drop, targetPrice: row.target_price },
        waitingSince: row.added_at,
      };
      const pending = { row, alert, variant, reason };
      if (alert.kind === 'back_in_stock' || alert.kind === 'preorder_arrived') waiting.push(pending);
      else now.push(pending);
    }

    if (next.wentOnSale && product.vendor && !late) {
      await client.query(
        'INSERT INTO pending_brand_promotions (device_id, vendor) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [row.device_id, product.vendor],
      );
    }
    await client.query(
      `UPDATE wishlist_items SET last_price = $3, last_available = $4, handle = $5, vendor = $6, variant_title = $7,
         low_stock_notified = $8, last_notified_price = $9, target_notified = $10, last_preorder = $11,
         known_variant_ids = $12, last_new_variant_at = $13, last_on_sale = $14, updated_at = now()
       WHERE device_id = $1 AND product_id = $2 AND variant_id = $15`,
      [row.device_id, row.product_id, variant.price, variant.available, product.handle, product.vendor, variant.title,
        next.lowStockNotified, next.lastNotifiedPrice, next.targetNotified, next.lastPreorder,
        next.knownVariantIds, next.lastNewVariantAt, after.onSale, row.variant_id],
    );
  }

  // Waves per variant: rows are in waiting order (added_at), so the first ones waited longest.
  for (const variantId of new Set(waiting.map((p) => p.variant.id))) {
    const group = waiting.filter((p) => p.variant.id === variantId);
    const firstWave = restockFirstWave(group.length, stock.get(variantId));
    group.forEach((p, i) => {
      p.reason.wave = i < firstWave ? 'first' : 'later';
      now.push(p);
    });
  }

  for (const { row, alert, variant, reason } of now) {
    const language = row.language as Language;
    if (!titles.has(language)) {
      const localized = await fetchStoreProduct(product.handle, language).catch(unlessTooMany);
      titles.set(language, localized?.title ?? product.title);
    }
    const { title, body } = messageFor(alert, titles.get(language)!, variant.price, language);
    const later = reason.wave === 'later';
    await client.query(
      `INSERT INTO notifications (device_id, event_id, product_id, kind, title, body, image, data, reason, send_after)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [row.device_id, event.id, product.id, alert.kind, title, body, variant.image ?? product.image,
        {
          type: alert.kind,
          path: productPath(product.handle, alert.kind),
          productId: product.id,
          // A later wave goes out only if the variant is still for sale then.
          ...(later && { recheck: { handle: product.handle, variantId: variant.id } }),
        },
        reason, later ? new Date(Date.now() + LATER_WAVE_MINUTES * 60_000) : null],
    );
  }
}

/** A product removed from the store: nothing to alert about any more. Sent alerts stay (history). */
async function handleProductDeleted(client: pg.PoolClient, payload: Record<string, unknown>, log: FastifyBaseLogger) {
  const productId = payload.id;
  if (typeof productId !== 'number') return;
  const wishlist = (await client.query('DELETE FROM wishlist_items WHERE product_id = $1', [productId])).rowCount ?? 0;
  const pending = (await client.query(`DELETE FROM notifications WHERE product_id = $1 AND status = 'pending'`, [productId])).rowCount ?? 0;
  const kpop = (await client.query('DELETE FROM kpop_products WHERE product_id = $1', [productId])).rowCount ?? 0;
  if (wishlist + pending + kpop > 0) log.info({ productId, wishlist, pending, kpop }, 'Deleted product cleaned up');
}

/** Takes one pending event (safe with several workers). Returns false when none is left. */
export async function processOne(log: FastifyBaseLogger): Promise<boolean> {
  const client = await pool.connect();
  let broken: Error | undefined;
  let event: EventRow | undefined;
  try {
    await client.query('BEGIN');
    const paused = storefrontPausedUntil() > Date.now();
    ({ rows: [event] } = await client.query(
      // Orders and parcels first, then fresh updates (products on a wishlist before the others), old ones last.
      // superseded: a newer update of the same product waits too; one read of its page is enough.
      `SELECT e.id, e.topic, e.payload, e.payload->>'inventory_item_id' AS inventory_item_id,
         e.received_at < now() - make_interval(hours => $4) AS late,
         e.topic = 'products/update' AND EXISTS (SELECT 1 FROM shopify_events n WHERE n.product_id = e.product_id
           AND n.topic = 'products/update' AND n.processed_at IS NULL AND n.attempts < $1 AND n.id > e.id) AS superseded
       FROM shopify_events e
       WHERE e.processed_at IS NULL AND e.attempts < $1 AND e.next_attempt_at <= now() AND NOT ($2 AND e.topic = ANY($3))
       ORDER BY e.topic = ANY($3), e.received_at < now() - make_interval(hours => $4),
         EXISTS (SELECT 1 FROM wishlist_items w WHERE w.product_id = e.product_id) DESC, e.id
       FOR UPDATE OF e SKIP LOCKED LIMIT 1`,
      [MAX_ATTEMPTS, paused, READS_PRODUCT, LATE_HOURS],
    ));
    if (!event) {
      await client.query('COMMIT');
      return false;
    }
    if (event.topic === 'orders/create') await handleOrderCreated(client, event.payload as never);
    else if (event.topic === 'orders/cancelled') await handleOrderCancelled(client, event.payload as never);
    else if (event.topic.startsWith('fulfillments/')) await handleFulfillment(client, event.payload as never);
    else if (event.topic === 'products/delete') await handleProductDeleted(client, event.payload, log);
    else if (event.topic === 'customers/redact') {
      await handleCustomerRedact(client, event.payload as never);
      log.warn({ eventId: event.id }, 'GDPR customers/redact processed — see gdpr_requests');
    } else if (event.topic === 'customers/data_request') {
      await handleCustomerDataRequest(client, event.payload as never);
      log.warn({ eventId: event.id }, 'GDPR customers/data_request recorded — STAFF ACTION, see gdpr_requests');
    } else if (event.topic === 'shop/redact') {
      await handleShopRedact(client, event.payload as never);
      log.warn({ eventId: event.id }, 'GDPR shop/redact recorded — STAFF ACTION, see gdpr_requests');
    } else if (!event.superseded) {
      const target = await productOf(event);
      const product = target ? await fetchStoreProduct(target.handle) : null;
      if (product && target) {
        await applyProduct(client, { id: event.id, topic: event.topic }, product, target.stock, event.late);
        // Website news for everyone who said yes (new arrival, marked down, best seller back).
        await recordProductNews(client, product, event.payload.published_at as string | null | undefined, event.late);
      }
      // A new product may be a K-pop release: refresh the catalog soon (debounced).
      if (event.topic === 'products/create') scheduleKpopSync(log);
    }
    // Processed: the payload (an order holds the customer's name, email and address) is no longer kept.
    await client.query(`UPDATE shopify_events SET processed_at = now(), attempts = attempts + 1, payload = '{}' WHERE id = $1`, [event.id]);
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK').catch((rollbackErr: Error) => { broken = rollbackErr; });
    if (!event) throw err;
    if (err instanceof TooManyRequests) {
      log.warn({ eventId: event.id, until: new Date(err.until).toISOString() }, 'Shop asked to slow down: product updates paused');
      await pool.query('UPDATE shopify_events SET next_attempt_at = to_timestamp($2) WHERE id = $1', [event.id, err.until / 1000]);
      return true;
    }
    log.error({ err, eventId: event.id }, 'Shopify event failed');
    // Retry later: 1, 2, 4, 8 minutes, then give up (last_error keeps the reason).
    await pool.query(
      `UPDATE shopify_events SET attempts = attempts + 1, last_error = $2,
         next_attempt_at = now() + interval '1 minute' * power(2, attempts) WHERE id = $1`,
      [event.id, String(err)],
    );
    return true;
  } finally {
    client.release(broken);
  }
}

let running: Promise<void> | null = null;
let again = false;
let stopping = false;

/** Processes the pending events, then sends the queued notifications, until both are done. Never runs twice at once. */
export function runWorker(log: FastifyBaseLogger) {
  if (running) {
    again = true;
    return running;
  }
  running = work(log).finally(() => { running = null; });
  return running;
}

async function work(log: FastifyBaseLogger) {
  try {
    do {
      again = false;
      const until = Date.now() + BATCH_MS;
      while (!stopping && (await processOne(log))) {
        if (Date.now() < until) continue;
        again = true; // more to do, after what is queued has left
        break;
      }
      await queueCartReminders(log);
      await queueConcertAlerts();
      await queuePreorderLastDay();
      await queueBrandPromotions(log);
      await queueWishlistReminders(log);
      await checkBlog(log);
      await checkBanner(log);
      await queueStoreNews(log);
      await purgeInactiveDevices(log);
      await sendPending(log);
      await checkReceipts(log);
    } while (again && !stopping);
    heartbeat.workerOk = Date.now();
    heartbeat.workerError = null;
  } catch (err) {
    heartbeat.workerError = String(err);
    log.error({ err }, 'Worker failed');
  }
}

/** Kicks the worker now and then on a timer (retries, events received while down). */
export function startWorker(log: FastifyBaseLogger, everyMs = 15_000) {
  const timer = setInterval(() => runWorker(log), everyMs);
  timer.unref();
  runWorker(log);
  // Stopping waits for a run in progress, so a batch accepted by Expo is recorded as sent before exit.
  return async () => {
    clearInterval(timer);
    stopping = true;
    await running;
  };
}
