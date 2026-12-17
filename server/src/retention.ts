import type { FastifyBaseLogger } from 'fastify';

import { pool } from './db';

/** An install not opened for this long (uninstalled, phone replaced) is deleted with all its data. */
export const RETENTION_MONTHS = 12;
export const EVENT_RETENTION_DAYS = 30;

let lastRun = 0;

/** devices.updated_at moves at every app launch (registration); everything else cascades. */
export async function purgeInactiveDevices(log: FastifyBaseLogger) {
  if (Date.now() - lastRun < 24 * 3600_000) return; // daily
  lastRun = Date.now();
  const { rowCount } = await pool.query(
    'DELETE FROM devices WHERE updated_at < now() - make_interval(months => $1)',
    [RETENTION_MONTHS],
  );
  if (rowCount) log.info({ deleted: rowCount }, 'Inactive installs deleted');
  // Customer ids no install uses any more (deleted or purged installs).
  await pool.query('DELETE FROM customers c WHERE NOT EXISTS (SELECT 1 FROM devices d WHERE d.customer_id = c.id)');
  // Webhooks: kept 30 days to look into a problem, then deleted (also those given up, payload included).
  const { rowCount: events } = await pool.query(
    `DELETE FROM shopify_events WHERE received_at < now() - make_interval(days => $1)`,
    [EVENT_RETENTION_DAYS],
  );
  if (events) log.info({ deleted: events }, 'Old Shopify events deleted');
}

/** "Delete my data": the install's shop customer id goes too, unless another install of the customer uses it. */
export async function deleteOrphanCustomer(customerId: string | null) {
  if (customerId == null) return;
  await pool.query(
    'DELETE FROM customers c WHERE c.id = $1 AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.customer_id = c.id)',
    [customerId],
  );
}
