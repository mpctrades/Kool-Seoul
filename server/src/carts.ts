import type { FastifyBaseLogger } from 'fastify';

import { pool } from './db';
import { cartReminderMessage } from './messages';
import { allows } from './preferences';
import { UTM_SOURCE, type Language } from './shopify';

/** A cart is "left" this long after its last change. */
export const CART_REMINDER_AFTER_HOURS = 24;

export type CartSnapshot = { token: string; itemCount: number; total: number; firstTitle?: string | null; image?: string | null };

/** Last cart seen in the app. A change of content restarts the 24 h and allows a new reminder. */
export async function saveCart(deviceId: string, cart: CartSnapshot) {
  await pool.query(
    `INSERT INTO carts (device_id, token, item_count, total, first_title, image) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (device_id) DO UPDATE SET token = $2, item_count = $3, total = $4, first_title = $5, image = $6,
       updated_at = CASE WHEN (carts.token, carts.item_count, carts.total) IS DISTINCT FROM ($2, $3, $4)
         THEN now() ELSE carts.updated_at END,
       reminded_at = CASE WHEN (carts.token, carts.item_count, carts.total) IS DISTINCT FROM ($2, $3, $4)
         THEN NULL ELSE carts.reminded_at END`,
    [deviceId, cart.token, cart.itemCount, cart.total, cart.firstTitle ?? null, cart.image ?? null],
  );
  await pool.query(
    `INSERT INTO cart_tokens (token, device_id, image, first_title) VALUES ($1, $2, $3, $4)
     ON CONFLICT (token) DO UPDATE SET image = COALESCE($3, cart_tokens.image),
       first_title = COALESCE($4, cart_tokens.first_title), seen_at = now()
     -- A token stays with the install that reported it first: another one cannot take over its order.
     WHERE cart_tokens.device_id = $2`,
    [cart.token, deviceId, cart.image ?? null, cart.firstTitle ?? null],
  );
}

/** Queues one reminder per left cart (the worker then sends it, after "do not disturb" if needed). */
export async function queueCartReminders(log: FastifyBaseLogger) {
  const { rows } = await pool.query(
    `UPDATE carts c SET reminded_at = now() FROM devices d
     WHERE d.id = c.device_id AND c.item_count > 0 AND c.reminded_at IS NULL
       AND c.updated_at < now() - make_interval(hours => $1)
     RETURNING c.device_id, c.item_count, c.first_title, c.image, d.language, d.alert_prefs`,
    [CART_REMINDER_AFTER_HOURS],
  );
  for (const row of rows) {
    if (!allows(row.alert_prefs, 'cart_reminder') || !row.first_title) continue;
    const { title, body } = cartReminderMessage(row.first_title, row.item_count, row.language as Language);
    await pool.query(
      `INSERT INTO notifications (device_id, kind, title, body, image, data) VALUES ($1, 'cart_reminder', $2, $3, $4, $5)`,
      [row.device_id, title, body, row.image,
        { type: 'cart_reminder', path: `/cart?utm_source=${UTM_SOURCE}&utm_medium=push&utm_campaign=cart_reminder` }],
    );
  }
  if (rows.length > 0) log.info({ count: rows.length }, 'Cart reminders queued');
}
