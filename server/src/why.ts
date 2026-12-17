import 'dotenv/config';

import { pool } from './db';

// "Why did I get this?": the rule, the Shopify event and the values behind one notification.
// Usage: npm run why -- <notification id>
async function main() {
  const id = Number(process.argv[2]);
  if (!id) throw new Error('Usage: npm run why -- <notification id>');
  const { rows } = await pool.query(
    `SELECT n.*, d.install_id, d.language, d.alert_prefs, e.topic AS event_topic, e.received_at AS event_received_at
     FROM notifications n JOIN devices d ON d.id = n.device_id LEFT JOIN shopify_events e ON e.id = n.event_id
     WHERE n.id = $1`,
    [id],
  );
  const n = rows[0];
  if (!n) throw new Error(`No notification ${id}`);
  const r = n.reason ?? {};
  console.log(`#${n.id} ${n.kind} — "${n.title}" / ${n.body}`);
  console.log(`To device ${n.device_id} (${n.language}), created ${n.created_at.toISOString()}`);
  if (n.event_topic) console.log(`Shopify event: ${n.event_topic}, received ${n.event_received_at.toISOString()}`);
  if (r.product) console.log(`Product: ${r.product.handle} (${r.product.vendor ?? ''}), variant ${r.variant?.title ?? r.variant?.id}`);
  if (r.before && r.after) {
    console.log(`Before: price ${r.before.price}, available ${r.before.available}` +
      (r.before.lastNotifiedPrice != null ? `, last price alert at ${r.before.lastNotifiedPrice}` : ''));
    console.log(`After:  price ${r.after.price}, available ${r.after.available}` +
      (r.after.stockLeft != null ? `, ${r.after.stockLeft} left` : '') + (r.after.preorder ? ', pre-order' : '') + (r.after.onSale ? ', on sale' : ''));
  }
  if (r.settings) console.log(`Customer settings: ${JSON.stringify(r.settings)}`);
  if (r.wave) console.log(`Restock wave: ${r.wave} (waiting since ${r.waitingSince})`);
  if (!r.rule) console.log(`(Sent before reasons were recorded) data: ${JSON.stringify(n.data)}`);
  else if (!r.before) console.log(`Details: ${JSON.stringify(r)}`);
  console.log(`Status: ${n.status}${n.error ? ` (${n.error})` : ''}` +
    (n.sent_at ? `, sent ${n.sent_at.toISOString()}` : '') + (n.opened_at ? `, opened ${n.opened_at.toISOString()}` : ', not opened'));
  await pool.end();
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
