// Local check of website news (server started with PUSH_DRY_RUN=1 STORE_NEWS_GROUP_MINUTES=0). Cleans up after itself.
import crypto from 'node:crypto';
import pg from 'pg';
import 'dotenv/config';

import { SITE_URL } from './shopify';

const B = `http://localhost:${process.env.PORT ?? 3000}`;
const secret = process.env.SHOPIFY_WEBHOOK_SECRET || process.env.SHOPIFY_CLIENT_SECRET!;
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (c: boolean, m: string) => { if (!c) failed++; console.log(c ? 'PASS' : 'FAIL', m); };

async function device(language: string, promotions: boolean) {
  const id = crypto.randomUUID();
  const H = { 'x-install-id': id, 'content-type': 'application/json' };
  await fetch(`${B}/api/device`, { method: 'PUT', headers: H, body: JSON.stringify({ platform: 'android', language, timezone: 'Asia/Seoul', country: 'US', pushToken: `ExponentPushToken[news-${language}-${promotions}]` }) });
  await fetch(`${B}/api/preferences`, { method: 'PUT', headers: H, body: JSON.stringify({ promotions }) });
  return id;
}
async function hook(topic: string, payload: object) {
  const body = JSON.stringify(payload);
  const hmac = crypto.createHmac('sha256', secret).update(body).digest('base64');
  return (await fetch(`${B}/webhooks/shopify`, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-shopify-hmac-sha256': hmac, 'x-shopify-topic': topic, 'x-shopify-webhook-id': crypto.randomUUID() } })).status;
}
const notes = async (install: string) => (await db.query(
  `SELECT n.kind, n.title, n.body, n.status, n.data->>'path' AS path FROM notifications n JOIN devices d ON d.id = n.device_id WHERE d.install_id = $1 ORDER BY n.id`, [install])).rows;

const HANDLE = process.argv[2] ?? process.env.E2E_HANDLE;
async function main() {
  if (!HANDLE) throw new Error('Pass a product handle of the store: npm run e2e-news -- <handle>');
  const p = await (await fetch(`${SITE_URL}/products/${HANDLE}.js`)).json();
  const en = await device('en', true), ja = await device('ja', true), off = await device('en', false);
  try {
    await db.query('DELETE FROM store_news WHERE product_id = $1', [p.id]);
    ok(await hook('products/update', { id: p.id, handle: p.handle, published_at: new Date().toISOString(), variants: [] }) === 200, 'webhook accepted');
    await sleep(25_000);
    const a = await notes(en), b = await notes(ja), c = await notes(off);
    console.log(JSON.stringify({ en: a, ja: b, off: c }, null, 1));
    ok(a.length === 1 && a[0].kind === 'new_arrival' && a[0].status === 'sent' && a[0].title === 'Just arrived', 'English customer who said yes: one new-arrival push, sent, in English');
    ok(b.length === 1 && b[0].title === '新商品が入荷しました', 'Japanese customer: in Japanese');
    ok(c.length === 0, 'customer who said no: nothing');
    await hook('products/update', { id: p.id, handle: p.handle, published_at: new Date().toISOString(), variants: [] });
    await sleep(20_000);
    ok((await notes(en)).length === 1, 'same product again: not told twice');
  } finally {
    await db.query('DELETE FROM devices WHERE install_id = ANY($1)', [[en, ja, off]]);
    await db.query('DELETE FROM store_news WHERE product_id = $1', [p.id]);
    await db.end();
  }
  if (failed) process.exit(1);
}
main();
