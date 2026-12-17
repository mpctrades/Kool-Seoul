// End-to-end check: signed Shopify webhooks → server → notifications, with a throwaway install.
// Run against a server started with PUSH_DRY_RUN=1 (nothing reaches a phone): npm run e2e
// Uses a real product of the store (fetched by handle: npm run e2e -- <handle>, or E2E_HANDLE) and a fake
// order id; cleans up after itself.
import crypto from 'node:crypto';
import pg from 'pg';
import 'dotenv/config';

import { SITE_URL } from './shopify';

const B = process.env.E2E_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;
const secret = process.env.SHOPIFY_WEBHOOK_SECRET || process.env.SHOPIFY_CLIENT_SECRET!;
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const id = crypto.randomUUID();
const H = { 'x-install-id': id, 'content-type': 'application/json' };
let failed = 0;
const ok = (c: boolean, m: string) => {
  if (!c) failed++;
  console.log(c ? 'PASS' : 'FAIL', m);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function hook(topic: string, payload: object, { sign = true, webhookId = crypto.randomUUID() } = {}) {
  const body = JSON.stringify(payload);
  const hmac = crypto.createHmac('sha256', sign ? secret : 'wrong').update(body).digest('base64');
  const r = await fetch(`${B}/webhooks/shopify`, { method: 'POST', body, headers: {
    'content-type': 'application/json', 'x-shopify-hmac-sha256': hmac, 'x-shopify-topic': topic, 'x-shopify-webhook-id': webhookId } });
  return r.status;
}
const notes = async (): Promise<{ kind: string; title: string; status: string; error: string | null }[]> => (await db.query('SELECT n.kind, n.title, n.status, n.error FROM notifications n JOIN devices d ON d.id = n.device_id WHERE d.install_id = $1 ORDER BY n.id', [id])).rows;

const HANDLE = process.argv[2] ?? process.env.E2E_HANDLE;
async function main() {
  if (!HANDLE) throw new Error('Pass a product handle of the store: npm run e2e -- <handle>');
  const p = await (await fetch(`${SITE_URL}/products/${HANDLE}.js`)).json();
  const PRODUCT = { id: p.id as number, handle: p.handle as string, variant: p.variants[0].id as number };
  // Seen at 25 % more than today's price, so the webhook makes a price drop.
  const seenAt = Math.round(p.variants[0].price * 1.25);
  try {
    ok((await fetch(`${B}/api/device`, { method: 'PUT', headers: H, body: JSON.stringify({ platform: 'android', language: 'en', timezone: 'Asia/Seoul', country: 'US', pushToken: 'ExponentPushToken[e2e-test-token]' }) })).status === 200, 'device registered');
    // Customer saw it at a higher price than the shop's today → price drop.
    await fetch(`${B}/api/wishlist`, { method: 'PUT', headers: H, body: JSON.stringify({ items: [{ productId: PRODUCT.id, variantId: PRODUCT.variant, handle: PRODUCT.handle, priceAdded: seenAt, price: seenAt, available: true, alerts: { backInStock: true, priceDrop: true } }] }) });

    ok(await hook('products/update', { id: PRODUCT.id, handle: PRODUCT.handle, variants: [] }, { sign: false }) === 401, 'bad signature refused');
    const wid = crypto.randomUUID();
    ok(await hook('products/update', { id: PRODUCT.id, handle: PRODUCT.handle, variants: [] }, { webhookId: wid }) === 200, 'signed products/update accepted');
    ok(await hook('products/update', { id: PRODUCT.id, handle: PRODUCT.handle, variants: [] }, { webhookId: wid }) === 200, 'Shopify retry (same id) accepted');
    await sleep(4000);
    let n = await notes();
    ok(n.filter((x) => x.kind === 'price_drop').length === 1, `one price-drop alert: ${JSON.stringify(n.map((x) => [x.kind, x.title, x.status, x.error]))}`);

    // Order from the app's cart, then the parcel ships.
    const cart = 'e2e' + crypto.randomBytes(12).toString('hex');
    ok((await fetch(`${B}/api/cart`, { method: 'PUT', headers: H, body: JSON.stringify({ token: cart, itemCount: 1, total: p.variants[0].price, firstTitle: p.title, image: null }) })).status === 204, 'cart reported');
    const orderId = 9_000_000_000_000 + Math.floor(Math.random() * 1e6);
    await hook('orders/create', { id: orderId, name: 'KS#E2E', cart_token: cart, order_status_url: `${SITE_URL}/x`, current_total_price: (p.variants[0].price / 100).toFixed(2), currency: 'USD',
      created_at: new Date().toISOString(), cancelled_at: null, line_items: [{ title: p.title, quantity: 1, product_id: PRODUCT.id }],
      customer: { email: 'e2e@example.com', first_name: 'Test' } });
    await sleep(3000);
    const orders = await (await fetch(`${B}/api/orders`, { headers: H })).json();
    ok(orders.orders?.length === 1 && orders.orders[0].name === 'KS#E2E', 'order appears in the app');
    const { rows: [ev] } = await db.query(`SELECT payload FROM shopify_events WHERE topic = 'orders/create' ORDER BY id DESC LIMIT 1`);
    ok(JSON.stringify(ev.payload) === '{}', 'order payload (customer details) emptied after processing');
    await hook('fulfillments/create', { id: orderId + 1, order_id: orderId, shipment_status: null, tracking_company: 'EMS', tracking_number: 'EE123456789KR', tracking_url: 'https://service.epost.go.kr/trace.RetrieveEmsRigiTraceList.comm?POST_CODE=EE123456789KR', created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    await sleep(3000);
    await hook('fulfillments/update', { id: orderId + 1, order_id: orderId, shipment_status: 'delivered', tracking_company: 'EMS', tracking_number: 'EE123456789KR', tracking_url: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    await sleep(3000);
    n = await notes();
    const steps = n.filter((x) => x.kind === 'order_update').map((x) => x.title);
    ok(steps.length === 3, `order notifications confirmed/shipped/delivered: ${JSON.stringify(steps)}`);
    ok(n.every((x) => x.status !== 'pending' && x.status !== 'failed'), `all handled by the sender: ${JSON.stringify(n.map((x) => [x.kind, x.status, x.error]))}`);
    ok(n.find((x) => x.kind === 'price_drop')?.status !== 'pending', 'price drop handled');
    const list = await (await fetch(`${B}/api/notifications`, { headers: H })).json();
    console.log('app notification centre:', JSON.stringify(list).slice(0, 400));
  } finally {
    const d = await fetch(`${B}/api/device`, { method: 'DELETE', headers: { 'x-install-id': id } });
    ok(d.status === 204, 'test device deleted');
    await db.query('DELETE FROM orders WHERE name = $1', ['KS#E2E']).catch(() => {});
    await db.end();
  }
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
