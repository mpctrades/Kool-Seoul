import type pg from 'pg';

/**
 * Mandatory compliance webhooks (GDPR). Shopify only sends these to the URLs set
 * in the app's configuration (Partner Dashboard → App setup → Compliance
 * webhooks) — they CANNOT be subscribed through the API. Point all three at
 * /webhooks/shopify; the signature check and the event queue are the same as for
 * every other webhook. Each one leaves a row in gdpr_requests (the paper trail).
 */

type Customer = { id?: number; email?: string };

/** customers/redact: erase what the server holds about this customer. */
export async function handleCustomerRedact(
  client: pg.PoolClient,
  payload: { customer?: Customer; orders_to_redact?: number[] },
) {
  const customerId = payload.customer?.id ?? null;
  const orders = payload.orders_to_redact ?? [];
  let unlinked = 0;
  let ordersDeleted = 0;
  if (customerId != null) {
    // Explicit, although the FK would also SET NULL when the customers row goes.
    unlinked = (await client.query('UPDATE devices SET customer_id = NULL WHERE customer_id = $1', [customerId])).rowCount ?? 0;
    await client.query('DELETE FROM customers WHERE id = $1', [customerId]);
    // The account recorded on app orders and their alerts goes too (those alerts are then no longer shown).
    await client.query('UPDATE orders SET customer_id = NULL WHERE customer_id = $1', [customerId]);
    await client.query('UPDATE notifications SET customer_id = NULL WHERE customer_id = $1', [customerId]);
  }
  if (orders.length > 0) {
    ordersDeleted = (await client.query('DELETE FROM orders WHERE id = ANY($1::bigint[])', [orders])).rowCount ?? 0;
  }
  await client.query(
    'INSERT INTO gdpr_requests (topic, customer_id, email, orders, note) VALUES ($1, $2, $3, $4, $5)',
    ['customers/redact', customerId, payload.customer?.email ?? null, orders,
      `done: customer row deleted, ${unlinked} device link(s) cleared, ${ordersDeleted} app order(s) deleted`],
  );
}

/** customers/data_request: the merchant must send the customer their data — staff action. */
export async function handleCustomerDataRequest(
  client: pg.PoolClient,
  payload: { customer?: Customer; orders_requested?: number[] },
) {
  const customerId = payload.customer?.id ?? null;
  const orders = payload.orders_requested ?? [];
  const devices = customerId != null
    ? (await client.query('SELECT count(*)::int AS n FROM devices WHERE customer_id = $1', [customerId])).rows[0].n as number
    : 0;
  const held = orders.length > 0
    ? (await client.query('SELECT id FROM orders WHERE id = ANY($1::bigint[])', [orders])).rows.map((r) => r.id as string)
    : [];
  await client.query(
    'INSERT INTO gdpr_requests (topic, customer_id, email, orders, note) VALUES ($1, $2, $3, $4, $5)',
    ['customers/data_request', customerId, payload.customer?.email ?? null, orders,
      `STAFF ACTION NEEDED within 30 days: send the customer their data. The server holds ${devices} linked device(s)`
      + (held.length > 0 ? ` and app order(s) ${held.join(', ')}` : '') + '.'],
  );
}

/** shop/redact: 48 h after a shop removes the app. For our own store this means staff work, not automation. */
export async function handleShopRedact(client: pg.PoolClient, payload: { shop_domain?: string }) {
  await client.query(
    'INSERT INTO gdpr_requests (topic, note) VALUES ($1, $2)',
    ['shop/redact',
      `STAFF ACTION NEEDED: shop ${payload.shop_domain ?? '?'} asked for erasure — wipe this database (backups included) within 30 days.`],
  );
}
