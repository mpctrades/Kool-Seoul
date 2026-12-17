import type { FastifyBaseLogger } from 'fastify';

import { pool } from './db';
import { brandPromotionMessage, wishlistReminderMessage } from './messages';
import { allows } from './preferences';
import type { Language } from './shopify';

/** Products of one brand often go on sale together: wait, then send one message per brand. */
const PROMOTION_GROUPING_MINUTES = 15;
const PROMOTION_EVERY_DAYS = 7;
const REMINDER_AFTER_DAYS = 30;
const REMINDER_EVERY_DAYS = 30;

/** Brand promotion ("Deals" family, only if turned on): once per brand and device per week. */
export async function queueBrandPromotions(log: FastifyBaseLogger) {
  const { rows } = await pool.query(
    `DELETE FROM pending_brand_promotions p USING devices d
     WHERE d.id = p.device_id AND p.first_seen < now() - make_interval(mins => $1)
     RETURNING p.device_id, p.vendor, d.language, d.alert_prefs`,
    [PROMOTION_GROUPING_MINUTES],
  );
  for (const row of rows) {
    if (!allows(row.alert_prefs, 'brand_promotion')) continue;
    const { rows: recent } = await pool.query(
      `SELECT 1 FROM notifications WHERE device_id = $1 AND kind = 'brand_promotion' AND data->>'vendor' = $2
         AND created_at > now() - make_interval(days => $3)`,
      [row.device_id, row.vendor, PROMOTION_EVERY_DAYS],
    );
    if (recent.length > 0) continue;
    const { rows: onSale } = await pool.query(
      `SELECT DISTINCT handle FROM wishlist_items WHERE device_id = $1 AND vendor = $2 AND last_on_sale AND last_available AND bought_at IS NULL`,
      [row.device_id, row.vendor],
    );
    if (onSale.length === 0) continue; // the sale ended within the grouping time
    const { title, body } = brandPromotionMessage(row.vendor, onSale.length, row.language as Language);
    await pool.query(
      `INSERT INTO notifications (device_id, kind, title, body, data, reason) VALUES ($1, 'brand_promotion', $2, $3, $4, $5)`,
      [row.device_id, title, body, { type: 'brand_promotion', vendor: row.vendor, path: 'app:/wishlist' },
        { rule: 'brand_promotion', vendor: row.vendor, products: onSale.map((r) => r.handle), oncePerDays: PROMOTION_EVERY_DAYS }],
    );
  }
  if (rows.length > 0) log.info({ checked: rows.length }, 'Brand promotions checked');
}

let lastReminderRun = 0;

/** Gentle reminder: available products waiting in the wishlist for a month, one grouped message a month at most. */
export async function queueWishlistReminders(log: FastifyBaseLogger) {
  if (Date.now() - lastReminderRun < 60 * 60_000) return; // hourly is plenty
  lastReminderRun = Date.now();
  const { rows } = await pool.query(
    `SELECT d.id, d.language, d.alert_prefs, count(DISTINCT w.product_id)::int AS waiting, array_agg(DISTINCT w.handle) AS handles
     FROM wishlist_items w JOIN devices d ON d.id = w.device_id
     WHERE w.last_available AND w.bought_at IS NULL AND w.added_at < now() - make_interval(days => $1)
       AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.device_id = d.id AND n.kind = 'wishlist_reminder'
                         AND n.created_at > now() - make_interval(days => $2))
     GROUP BY d.id`,
    [REMINDER_AFTER_DAYS, REMINDER_EVERY_DAYS],
  );
  let queued = 0;
  for (const row of rows) {
    if (!allows(row.alert_prefs, 'wishlist_reminder')) continue;
    const { title, body } = wishlistReminderMessage(row.waiting, row.language as Language);
    await pool.query(
      `INSERT INTO notifications (device_id, kind, title, body, data, reason) VALUES ($1, 'wishlist_reminder', $2, $3, $4, $5)`,
      [row.id, title, body, { type: 'wishlist_reminder', path: 'app:/wishlist' },
        { rule: 'wishlist_reminder', products: row.handles, waitingDays: REMINDER_AFTER_DAYS, oncePerDays: REMINDER_EVERY_DAYS }],
    );
    queued++;
  }
  if (queued > 0) log.info({ queued }, 'Wishlist reminders queued');
}
