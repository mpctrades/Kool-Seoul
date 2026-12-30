// Shopify webhooks against a real PostgreSQL database, with a pretend shop (no network, nothing sent).
// Runs only with TEST_DATABASE_URL set to a local ks_app_dev or *_test database, never the live one.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';

import { fetchStoreProduct, resetStorefrontPace, retryAfterMs, storefrontPausedUntil, TooManyRequests } from './shopify';

const realFetch = globalThis.fetch;
/** What the pretend shop answers for a product page. */
let shop: (url: string) => Response;
let asked: string[] = [];
globalThis.fetch = (async (input: string | URL | Request) => {
  asked.push(String(input));
  return shop(String(input));
}) as typeof fetch;

const productPage = (id: number, available = true, price = 2000) =>
  Response.json({ id, handle: `p-${id}`, title: 'Serum', vendor: 'BRAND', tags: [], featured_image: null,
    variants: [{ id: id + 1, title: 'Default', price, compare_at_price: null, available, featured_image: null }] });
const tooMany = (retryAfter?: string) => new Response('', { status: 429, headers: retryAfter ? { 'retry-after': retryAfter } : {} });

beforeEach(() => {
  resetStorefrontPace();
  asked = [];
});
after(() => { globalThis.fetch = realFetch; });

test('product pages are read one at a time, with a gap', async () => {
  shop = () => productPage(1);
  const start = Date.now();
  await Promise.all([1, 2, 3].map(() => fetchStoreProduct('p-1')));
  assert.ok(Date.now() - start >= 950, `three reads take two gaps: ${Date.now() - start} ms`);
});

test('"too many requests": everyone waits, and nobody asks during the pause', async () => {
  shop = () => tooMany('120');
  await assert.rejects(fetchStoreProduct('p-1'), TooManyRequests);
  assert.ok(storefrontPausedUntil() > Date.now() + 115_000, 'the shop said 120 seconds');
  shop = () => productPage(1);
  await assert.rejects(fetchStoreProduct('p-1'), TooManyRequests);
  assert.equal(asked.length, 1);
});

test('Retry-After: seconds or a date; nonsense is ignored', () => {
  const now = Date.parse('2026-12-30T00:00:00Z');
  assert.equal(retryAfterMs('30', now), 30_000);
  assert.equal(retryAfterMs('Wed, 30 Dec 2026 00:01:00 GMT', now), 60_000);
  for (const h of [null, '', 'soon', '-5']) assert.equal(retryAfterMs(h, now), 0);
});

const TEST_DB = process.env.TEST_DATABASE_URL;
function safeTestDatabase(url: string) {
  const u = new URL(url);
  const name = u.pathname.slice(1);
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname) && (name === 'ks_app_dev' || name.endsWith('_test'));
}

describe('Shopify updates in the database', { skip: !TEST_DB ? 'TEST_DATABASE_URL not set' : false }, () => {
  let pool: typeof import('./db').pool;
  let processOne: typeof import('./events').processOne;
  let syncConcerts: typeof import('./kpop').syncConcerts;
  const log = { info() {}, warn() {}, error() {} } as unknown as Parameters<typeof processOne>[0];
  const tag = `test-${crypto.randomBytes(4).toString('hex')}`;
  const install = crypto.randomUUID();
  let device = '';
  let nextId = 9_400_000_000_000 + Math.floor(Math.random() * 1_000_000) * 10;

  before(async () => {
    if (!safeTestDatabase(TEST_DB!)) throw new Error('TEST_DATABASE_URL must be a local ks_app_dev or *_test database');
    process.env.DATABASE_URL = TEST_DB;
    process.env.KPOP_ENABLED = '1';
    ({ pool } = await import('./db'));
    ({ processOne } = await import('./events'));
    ({ syncConcerts } = await import('./kpop'));
    const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM shopify_events WHERE processed_at IS NULL');
    assert.equal(n, 0, 'the test database has waiting events of its own');
    device = (await pool.query(`INSERT INTO devices (install_id, platform, language) VALUES ($1, 'android', 'en') RETURNING id`, [install])).rows[0].id;
  });
  after(async () => {
    if (!pool) return;
    await pool.query('DELETE FROM devices WHERE install_id = $1', [install]);
    await pool.query('DELETE FROM shopify_events WHERE webhook_id LIKE $1', [`${tag}%`]);
    await pool.query('DELETE FROM store_products WHERE product_id >= 9400000000000');
    await pool.query('DELETE FROM store_news WHERE product_id >= 9400000000000');
    await pool.query(`DELETE FROM kpop_concerts WHERE id LIKE 'web:%:TESTARTIST%'`);
    await pool.end();
  });

  /** A sold-out product on the phone's wishlist. */
  async function wished() {
    const id = (nextId += 10);
    await pool.query(
      `INSERT INTO wishlist_items (device_id, product_id, variant_id, handle, price_added, last_price, last_available, alert_back_in_stock, alert_price_drop, added_at)
       VALUES ($1, $2, $3, $4, 2000, 2000, false, true, true, now())`,
      [device, id, id + 1, `p-${id}`],
    );
    return id;
  }
  async function webhook(id: number, hoursAgo = 0, topic = 'products/update') {
    const { rows } = await pool.query(
      `INSERT INTO shopify_events (webhook_id, topic, payload, product_id, received_at) VALUES ($1, $2, $3, $4, now() - make_interval(hours => $5)) RETURNING id`,
      [`${tag}-${crypto.randomUUID()}`, topic, { id, handle: `p-${id}`, variants: [] }, id, hoursAgo],
    );
    return rows[0].id as number;
  }
  const eventRow = async (id: number) => (await pool.query('SELECT * FROM shopify_events WHERE id = $1', [id])).rows[0];
  const alerts = async (id: number) => (await pool.query('SELECT kind FROM notifications WHERE device_id = $1 AND product_id = $2', [device, id])).rows.map((r) => r.kind);
  const available = async (id: number) => (await pool.query('SELECT last_available FROM wishlist_items WHERE product_id = $1', [id])).rows[0].last_available;
  async function drain() { let n = 0; while (await processOne(log)) n++; return n; }

  test('refused by the shop: the update waits, is not an error, and the alert still goes out once', async () => {
    const id = await wished();
    const event = await webhook(id);
    shop = () => tooMany();
    await drain();
    const waiting = await eventRow(event);
    assert.equal(waiting.processed_at, null);
    assert.equal(waiting.attempts, 0, 'a refusal is not a failed try');
    assert.equal(waiting.last_error, null);
    assert.ok(waiting.next_attempt_at > new Date());
    assert.deepEqual(await alerts(id), []);

    resetStorefrontPace();
    await pool.query('UPDATE shopify_events SET next_attempt_at = now() WHERE id = $1', [event]);
    shop = () => productPage(id);
    await drain();
    assert.ok((await eventRow(event)).processed_at);
    assert.deepEqual(await alerts(id), ['back_in_stock']);
  });

  test('an old update refreshes the product but tells nobody, then or later', async () => {
    const id = await wished();
    await webhook(id, 7);
    shop = () => productPage(id, true, 1000);
    await drain();
    assert.equal(await available(id), true);
    assert.deepEqual(await alerts(id), []);
    await webhook(id);
    await drain();
    assert.deepEqual(await alerts(id), [], 'the same restock is not told with the next update');
  });

  test('several updates of one product: one read of its page, one alert', async () => {
    const id = await wished();
    const events = [await webhook(id), await webhook(id), await webhook(id)];
    shop = () => productPage(id);
    assert.equal(await drain(), 3);
    assert.equal(asked.filter((u) => u.endsWith(`p-${id}.js`)).length, 1);
    for (const e of events) assert.ok((await eventRow(e)).processed_at);
    assert.deepEqual(await alerts(id), ['back_in_stock']);
  });

  test('the same versions as before are not "new versions"; a really new one is told', async () => {
    const id = await wished();
    await pool.query('UPDATE wishlist_items SET last_available = true, known_variant_ids = $2 WHERE product_id = $1', [id, [id + 1]]);
    await webhook(id);
    shop = () => productPage(id);
    await drain();
    assert.deepEqual(await alerts(id), []);
    await pool.query('UPDATE wishlist_items SET known_variant_ids = $2 WHERE product_id = $1', [id, [id + 2]]);
    await webhook(id);
    await drain();
    assert.deepEqual(await alerts(id), ['new_variant']);
  });

  test('order: orders, then fresh updates (wishlist products first), then old ones; orders go on during a pause', async () => {
    const old = (nextId += 10), plain = (nextId += 10);
    const id = await wished();
    const events = { old: await webhook(old, 8), plain: await webhook(plain), wished: await webhook(id), order: await webhook(1, 0, 'orders/cancelled') };
    shop = (url) => productPage(Number(/p-(\d+)/.exec(url)![1]));
    await drain();
    const { rows } = await pool.query('SELECT id FROM shopify_events WHERE id = ANY($1) ORDER BY processed_at', [Object.values(events)]);
    assert.deepEqual(rows.map((r) => r.id), [events.order, events.wished, events.plain, events.old]);

    shop = () => tooMany();
    await assert.rejects(fetchStoreProduct('x'), TooManyRequests);
    const update = await webhook(plain);
    const order = await webhook(1, 0, 'orders/cancelled');
    await drain();
    assert.ok((await eventRow(order)).processed_at);
    assert.equal((await eventRow(update)).processed_at, null);
    resetStorefrontPace();
    await pool.query('UPDATE shopify_events SET processed_at = now() WHERE id = $1', [update]);
  });

  test('a real error is still counted and given up', async () => {
    const event = await webhook((nextId += 10));
    shop = () => new Response('', { status: 500 });
    await processOne(log);
    const row = await eventRow(event);
    assert.equal(row.attempts, 1);
    assert.match(row.last_error, /HTTP 500/);
    await pool.query('UPDATE shopify_events SET processed_at = now() WHERE id = $1', [event]);
  });

  test('concerts: loaded from the page; a broken, empty or half-read page keeps the last good list', async () => {
    const year = new Date().getUTCFullYear() + 1;
    const cr = (day: string, a: string) => `<div class="cr" data-k="Japan" data-a="${a}"><div class="cal"><b>${day}</b></div><h4>${a}</h4><p>Tour<br>📍 Tokyo · Dome</p></div>`;
    const calendar = (...rows: string[]) => new Response(`<section class="mo" data-kc-month><h2>March ${year}</h2>${rows.join('')}</section>`);
    const stored = async () => (await pool.query(`SELECT artist, country, announced_at FROM kpop_concerts WHERE group_key LIKE 'TESTARTIST%' ORDER BY artist`)).rows;
    shop = () => calendar(cr('05', 'TESTARTISTA'), cr('06', 'TESTARTISTB'));
    await syncConcerts(log);
    assert.deepEqual((await stored()).map((c) => [c.artist, c.country]), [['TESTARTISTA', 'JP'], ['TESTARTISTB', 'JP']]);
    assert.ok((await stored()).every((c) => c.announced_at), 'the first list is not news');
    for (const bad of [() => new Response('down', { status: 503 }), () => new Response('<html>new design</html>'), () => calendar(), () => calendar(cr('05', 'TESTARTISTA'), cr('??', 'TESTARTISTB'))]) {
      shop = bad;
      await syncConcerts(log);
      assert.equal((await stored()).length, 2);
    }
    // Version 1: a concert added later is shown but not told, and stays untold when alerts are turned on afterwards.
    await pool.query(`INSERT INTO kpop_follows (device_id, group_key) VALUES ($1, 'TESTARTISTA')`, [device]);
    const { queueConcertAlerts } = await import('./kpop');
    const told = async () => (await pool.query(`SELECT count(*)::int AS n FROM notifications WHERE device_id = $1 AND kind LIKE 'kpop_concert%'`, [device])).rows[0].n;
    const french = (soon: number) => pool.query(
      `INSERT INTO kpop_concerts (id, group_key, title, artist, city, country, venue, starts_at) VALUES ($1, 'TESTARTISTA', 'T', 'TESTARTISTA', 'Paris', 'FR', '', now() + make_interval(days => $2))`,
      [`web:${soon}:TESTARTISTA:paris`, soon]);
    await french(5);
    await queueConcertAlerts();
    assert.equal(await told(), 0);
    process.env.KPOP_CONCERT_ALERTS = '1';
    await pool.query(`DELETE FROM kpop_concerts WHERE city = 'Paris' AND group_key = 'TESTARTISTA'`);
    await french(200);
    await queueConcertAlerts();
    assert.equal(await told(), 1, 'the switch turns them on');
    delete process.env.KPOP_CONCERT_ALERTS;
    shop = () => calendar(cr('05', 'TESTARTISTA'));
    await syncConcerts(log);
    assert.deepEqual((await stored()).map((c) => c.artist), ['TESTARTISTA'], 'a concert taken off the page goes');
  });
});
