import 'dotenv/config';
import Fastify from 'fastify';

import { pool } from './db';
import { messageFor } from './messages';
import { allows } from './preferences';
import { sendPending } from './push';
import type { Alert } from './rules';
import { fetchStoreProduct, productPath, type Language } from './shopify';

// Queues a real-looking wishlist alert for every device that has a push token, then sends it.
// Goes through the alert settings, "do not disturb" and the notification centre like a real one.
// Usage: npm run test-push -- [back_in_stock|price_drop] [product-handle|-] [device id]
// Without a handle (or "-"), each device gets its newest wishlist product. With a device id, only that one.
async function main() {
  const kind = (process.argv[2] ?? 'back_in_stock') as Alert['kind'];
  if (kind !== 'back_in_stock' && kind !== 'price_drop') throw new Error('Kind: back_in_stock or price_drop');
  const handleArg = process.argv[3] === '-' ? undefined : process.argv[3];
  const deviceArg = process.argv[4] ?? null;

  const { rows: devices } = await pool.query(
    `SELECT d.id, d.language, d.alert_prefs,
       (SELECT handle FROM wishlist_items w WHERE w.device_id = d.id ORDER BY added_at DESC LIMIT 1) AS handle
     FROM devices d WHERE d.push_token IS NOT NULL AND ($1::uuid IS NULL OR d.id = $1)`,
    [deviceArg],
  );

  for (const device of devices) {
    const handle = handleArg ?? device.handle;
    if (!handle) {
      console.log(`${device.id}: empty wishlist, pass a product handle`);
      continue;
    }
    if (!allows(device.alert_prefs, kind)) {
      console.log(`${device.id}: ${kind} switched off in the alert settings`);
      continue;
    }
    const language = device.language as Language;
    const product = await fetchStoreProduct(handle, language);
    const variant = product?.variants[0];
    if (!product || !variant) throw new Error(`Product ${handle} not found`);

    const oldPrice = Math.round(variant.price * 1.25);
    const alert: Alert = kind === 'back_in_stock' ? { kind } : { kind, percent: 20, oldPrice };
    const { title, body } = messageFor(alert, product.title, variant.price, language);
    await pool.query(
      `INSERT INTO notifications (device_id, product_id, kind, title, body, image, data)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [device.id, product.id, kind, title, body, variant.image ?? product.image,
        { type: kind, path: productPath(product.handle, kind), productId: product.id, test: true }],
    );
    console.log(`${device.id}: queued "${title}" (${product.title})`);
  }

  await sendPending(Fastify({ logger: true }).log);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
