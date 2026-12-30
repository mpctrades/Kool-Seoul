import type pg from 'pg';

import { isPreorder } from './kpop';
import { orderMessage, preorderShippedMessage, type OrderStep } from './messages';
import { allows } from './preferences';
import { imageUrl, type Language } from './shopify';

type OrderPayload = {
  id: number;
  name: string;
  cart_token: string | null;
  order_status_url: string | null;
  current_total_price: string;
  currency: string;
  created_at: string;
  cancelled_at: string | null;
  line_items: { title: string; quantity: number; product_id: number | null }[];
  /** The shop account that placed the order; null or missing for a guest checkout. */
  customer?: { id?: number | null } | null;
};

type FulfillmentPayload = {
  id: number;
  order_id: number;
  shipment_status: string | null;
  tracking_company: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  created_at: string;
  updated_at: string;
  line_items?: { title: string; product_id: number | null }[];
};

/** Delivery steps that deserve a push; the rest (label printed, in transit…) only update the screen. */
const STEP_FOR_STATUS: Record<string, OrderStep> = {
  out_for_delivery: 'out_for_delivery',
  delivered: 'delivered',
  attempted_delivery: 'problem',
  failure: 'problem',
};

/** Service message: on by default (order tracking switch), never capped. A pre-order gets its own "shipped". */
async function notify(client: pg.PoolClient, orderId: number, step: OrderStep, preorderTitle?: string) {
  const { rows } = await client.query(
    `SELECT o.device_id, o.name, o.image, o.customer_id, d.language, d.alert_prefs FROM orders o JOIN devices d ON d.id = o.device_id WHERE o.id = $1`,
    [orderId],
  );
  const order = rows[0];
  const kind = preorderTitle ? 'preorder_shipped' : 'order_update';
  if (!order || !allows(order.alert_prefs, kind)) return;
  const language = order.language as Language;
  const { title, body } = preorderTitle ? preorderShippedMessage(preorderTitle, order.name, language) : orderMessage(step, order.name, language);
  await client.query(
    // customer_id: the order's account. The alert is pushed (src/push.ts) and shown in the notification centre
    // (src/notification-centre.ts) only while that account is signed in on the phone.
    `INSERT INTO notifications (device_id, kind, title, body, image, data, reason, customer_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [order.device_id, kind, title, body, order.image, { type: kind, step, order: orderId, path: `app:/orders/${orderId}` },
      { rule: kind, step, order: orderId }, order.customer_id ?? null],
  );
}

/**
 * After an app order: its products are no longer talked about (wishlist alerts stop, pending ones are
 * dropped), and the notifications opened in the 7 days before that led to it are credited with the purchase.
 */
async function afterPurchase(client: pg.PoolClient, deviceId: string, orderId: number, productIds: number[]) {
  await client.query(
    'UPDATE wishlist_items SET bought_at = now() WHERE device_id = $1 AND product_id = ANY($2) AND bought_at IS NULL',
    [deviceId, productIds],
  );
  await client.query(
    `UPDATE notifications SET status = 'skipped', error = 'product bought since'
     WHERE device_id = $1 AND status = 'pending' AND product_id = ANY($2) AND kind NOT IN ('order_update', 'preorder_shipped')`,
    [deviceId, productIds],
  );
  await client.query(
    `UPDATE notifications SET purchase_order_id = $2
     WHERE device_id = $1 AND purchase_order_id IS NULL AND opened_at > now() - interval '7 days'
       AND kind NOT IN ('order_update', 'preorder_shipped') AND (product_id IS NULL OR product_id = ANY($3))`,
    [deviceId, orderId, productIds],
  );
}

/** The order's shop account, or null (guest checkout). */
function customerIdOf(order: OrderPayload): number | null {
  const id = Number(order.customer?.id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** orders/create: an order paid from the app's cart becomes trackable on that phone. */
export async function handleOrderCreated(client: pg.PoolClient, order: OrderPayload) {
  if (!order.cart_token) return;
  const { rows } = await client.query('SELECT device_id, image, first_title FROM cart_tokens WHERE token = $1', [order.cart_token.split('?')[0]]);
  const deviceId = rows[0]?.device_id;
  if (!deviceId) return; // not an app order
  const productIds = order.line_items.map((l) => l.product_id).filter((id): id is number => id != null);
  // Pre-order lines, as they are now (the tag is often removed before shipping).
  const { rows: kpop } = await client.query('SELECT product_id, tags, title FROM kpop_products WHERE product_id = ANY($1)', [productIds]);
  const preorderTitles = order.line_items
    .filter((l) => /pre-?order|予約/i.test(l.title) || kpop.some((k) => k.product_id === l.product_id && isPreorder(k)))
    .map((l) => l.title);
  const { rowCount } = await client.query(
    `INSERT INTO orders (id, device_id, name, status_url, total, currency, item_count, first_title, image, cancelled_at, created_at,
       product_ids, preorder_titles, customer_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) ON CONFLICT (id) DO NOTHING`,
    [order.id, deviceId, order.name, order.order_status_url, Math.round(Number(order.current_total_price) * 100), order.currency,
      order.line_items.reduce((n, l) => n + l.quantity, 0), rows[0].first_title ?? order.line_items[0]?.title ?? null,
      rows[0].image ? imageUrl(rows[0].image, 600) : null, order.cancelled_at, order.created_at, productIds, preorderTitles,
      customerIdOf(order)],
  );
  if (!rowCount) return; // Shopify retry
  // Bought: no "still thinking about it?" for this cart, even if the app never sees the emptied cart.
  await client.query('UPDATE carts SET reminded_at = now() WHERE device_id = $1 AND token = $2 AND reminded_at IS NULL',
    [deviceId, order.cart_token.split('?')[0]]);
  await afterPurchase(client, deviceId, order.id, productIds);
  await notify(client, order.id, 'confirmed');
}

/** orders/cancelled: shown on the tracking screen, no push (the shop's email explains it). */
export async function handleOrderCancelled(client: pg.PoolClient, order: OrderPayload) {
  await client.query('UPDATE orders SET cancelled_at = $2 WHERE id = $1', [order.id, order.cancelled_at ?? new Date().toISOString()]);
}

/** fulfillments/create and /update: "your parcel has left", then out for delivery, delivered. */
export async function handleFulfillment(client: pg.PoolClient, f: FulfillmentPayload) {
  const { rowCount: known } = await client.query('SELECT 1 FROM orders WHERE id = $1', [f.order_id]);
  if (!known) return;
  const { rows } = await client.query(
    `INSERT INTO shipments (id, order_id, shipment_status, tracking_company, tracking_number, tracking_url, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (id) DO UPDATE SET shipment_status = $3, tracking_company = $4, tracking_number = $5, tracking_url = $6, updated_at = $8
     RETURNING notified_status`,
    [f.id, f.order_id, f.shipment_status, f.tracking_company, f.tracking_number, f.tracking_url, f.created_at, f.updated_at],
  );
  const step = rows[0].notified_status === null ? 'shipped' : STEP_FOR_STATUS[f.shipment_status ?? ''];
  if (!step || step === rows[0].notified_status) return;
  await client.query('UPDATE shipments SET notified_status = $2 WHERE id = $1', [f.id, step]);
  // A parcel with pre-ordered items: "your pre-order is on its way" instead of the plain "shipped".
  let preorderTitle: string | undefined;
  if (step === 'shipped') {
    const { rows: [o] } = await client.query('SELECT preorder_titles FROM orders WHERE id = $1', [f.order_id]);
    const titles: string[] = o?.preorder_titles ?? [];
    preorderTitle = f.line_items ? f.line_items.map((l) => l.title).find((t) => titles.includes(t)) : titles[0];
  }
  await notify(client, f.order_id, step, preorderTitle);
}
