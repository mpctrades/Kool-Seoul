// Notification centre filter, against a real PostgreSQL database (the API's SQL is what is tested).
// Runs only with TEST_DATABASE_URL set to a local development or test database, never the live one:
//   TEST_DATABASE_URL=postgres://localhost:5433/ks_app_dev npm test
// Uses throwaway installs (random ids, no push token) and deletes them at the end. Sends nothing.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, describe, test } from 'node:test';

import type { FastifyInstance } from 'fastify';

const TEST_DB = process.env.TEST_DATABASE_URL;

function safeTestDatabase(url: string) {
  const u = new URL(url);
  const name = u.pathname.slice(1);
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname) && (name === 'ks_app_dev' || name.endsWith('_test'));
}

const SECRET = 'centre-test-secret';
const ACCOUNT_A = 9_100_000_000_001;
const ACCOUNT_B = 9_100_000_000_002;

describe('notification centre', { skip: !TEST_DB ? 'TEST_DATABASE_URL not set' : false }, () => {
  let app: FastifyInstance;
  let pool: typeof import('./db').pool;
  let transaction: typeof import('./db').transaction;
  let sendPending: typeof import('./push').sendPending;
  let handleOrderCreated: typeof import('./orders').handleOrderCreated;
  const installs: string[] = [];

  before(async () => {
    if (!safeTestDatabase(TEST_DB!)) throw new Error('TEST_DATABASE_URL must be a local ks_app_dev or *_test database');
    process.env.DATABASE_URL = TEST_DB;
    process.env.APP_SECRET = SECRET;
    ({ pool, transaction } = await import('./db'));
    process.env.PUSH_DRY_RUN = '1'; // nothing goes to Expo
    ({ sendPending } = await import('./push'));
    ({ handleOrderCreated } = await import('./orders'));
    const { apiRoutes } = await import('./api');
    const Fastify = (await import('fastify')).default;
    app = Fastify();
    await app.register(apiRoutes);
    await app.ready();
    const { rows } = await pool.query('SELECT current_database() AS db');
    assert.ok(rows[0].db === 'ks_app_dev' || rows[0].db.endsWith('_test'), `connected to ${rows[0].db}`);
  });

  after(async () => {
    if (pool) {
      await pool.query('DELETE FROM orders WHERE device_id IN (SELECT id FROM devices WHERE install_id = ANY($1))', [installs]);
      await pool.query('DELETE FROM devices WHERE install_id = ANY($1)', [installs]);
      await pool.query('DELETE FROM customers c WHERE id = ANY($1) AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.customer_id = c.id)', [[ACCOUNT_A, ACCOUNT_B]]);
      await app.close();
      await pool.end();
    }
  });

  function link(customerId: number) {
    const ts = Math.floor(Date.now() / 1000);
    return { customerId: String(customerId), ts, sig: crypto.createHmac('sha256', SECRET).update(`${customerId}:${ts}`).digest('hex') };
  }

  /** PUT /api/device as the app does: signed in as `account`, or signed out (null). */
  async function signIn(install: string, account: number | null) {
    const res = await app.inject({
      method: 'PUT', url: '/api/device', headers: { 'x-install-id': install },
      payload: { platform: 'ios', language: 'en', timezone: 'Asia/Seoul', customer: account ? link(account) : null },
    });
    assert.equal(res.statusCode, 200);
  }

  async function newPhone(account: number | null) {
    const install = crypto.randomUUID();
    installs.push(install);
    await signIn(install, account);
    return install;
  }

  async function centre(install: string) {
    const res = await app.inject({ method: 'GET', url: '/api/notifications', headers: { 'x-install-id': install } });
    assert.equal(res.statusCode, 200);
    const body = res.json() as { filter?: string; notifications: { id: number; kind: string; family: string; readAt: string | null }[] };
    assert.equal(body.filter, 'account-v1');
    return body.notifications;
  }

  async function markRead(install: string, ids?: number[]) {
    const res = await app.inject({
      method: 'POST', url: '/api/notifications/read', headers: { 'x-install-id': install, 'content-type': 'application/json' },
      payload: ids ? { ids } : '',
    });
    assert.equal(res.statusCode, 204);
  }

  let orderId = 9_200_000_000_000 + Math.floor(Math.random() * 1_000_000);
  /** An order paid from this phone's cart (the real orders/create path), by `account` or as a guest. */
  async function orderFromPhone(install: string, account: number | null) {
    const token = crypto.randomBytes(16).toString('hex');
    const cart = await app.inject({
      method: 'PUT', url: '/api/cart', headers: { 'x-install-id': install },
      payload: { token, itemCount: 1, total: 2600, image: null, firstTitle: null },
    });
    assert.equal(cart.statusCode, 204);
    const id = ++orderId;
    await transaction((client) => handleOrderCreated(client, {
      id, name: `#T${id % 100000}`, cart_token: token, order_status_url: null, current_total_price: '26.00', currency: 'USD',
      created_at: new Date().toISOString(), cancelled_at: null,
      line_items: [{ title: 'Test serum', quantity: 1, product_id: null }],
      customer: account ? { id: account } : null,
    }));
    const { rows } = await pool.query(`SELECT id FROM notifications WHERE data->>'order' = $1 AND kind = 'order_update'`, [String(id)]);
    assert.equal(rows.length, 1, 'order confirmed alert created');
    return rows[0].id as number;
  }

  async function deviceId(install: string) {
    return (await pool.query('SELECT id FROM devices WHERE install_id = $1', [install])).rows[0].id as string;
  }

  async function isRead(id: number) {
    return (await pool.query('SELECT read_at FROM notifications WHERE id = $1', [id])).rows[0].read_at !== null;
  }

  test("account A's order alerts: hidden after sign-out and to account B, shown again when A signs back in", async () => {
    const phone = await newPhone(ACCOUNT_A);
    const alert = await orderFromPhone(phone, ACCOUNT_A);
    assert.ok((await centre(phone)).some((n) => n.id === alert), 'A sees the alert');

    await signIn(phone, null);
    assert.ok(!(await centre(phone)).some((n) => n.id === alert), 'hidden once signed out');
    await markRead(phone);
    assert.equal(await isRead(alert), false, '"mark all as read" while signed out leaves it alone');
    await markRead(phone, [alert]);
    assert.equal(await isRead(alert), false, '"mark as read" with its id while signed out leaves it alone');

    await signIn(phone, ACCOUNT_B);
    assert.ok(!(await centre(phone)).some((n) => n.id === alert), 'hidden from account B');
    await markRead(phone);
    assert.equal(await isRead(alert), false, "B's \"mark all as read\" leaves it alone");

    await signIn(phone, ACCOUNT_A);
    const back = (await centre(phone)).find((n) => n.id === alert);
    assert.ok(back, 'shown again when A signs back in');
    assert.equal(back.readAt, null, 'still unread for A');
    await markRead(phone);
    assert.equal(await isRead(alert), true, "A's \"mark all as read\" marks it");
  });

  test("B's own order on the same phone is shown to B only", async () => {
    const phone = await newPhone(ACCOUNT_B);
    const alert = await orderFromPhone(phone, ACCOUNT_B);
    assert.ok((await centre(phone)).some((n) => n.id === alert));
    await signIn(phone, ACCOUNT_A);
    assert.ok(!(await centre(phone)).some((n) => n.id === alert));
  });

  test('guest orders and order alerts from before the account was recorded are never shown', async () => {
    const phone = await newPhone(null);
    const guest = await orderFromPhone(phone, null);
    assert.ok(!(await centre(phone)).some((n) => n.id === guest), 'guest order hidden while signed out');
    await signIn(phone, ACCOUNT_A);
    assert.ok(!(await centre(phone)).some((n) => n.id === guest), 'guest order hidden once signed in');

    // An order alert as created before migration 019 (no account recorded).
    const { rows } = await pool.query(
      `INSERT INTO notifications (device_id, kind, title, body, data, status) VALUES ($1, 'order_update', 'Old', 'Old order', '{}', 'sent') RETURNING id`,
      [await deviceId(phone)],
    );
    assert.ok(!(await centre(phone)).some((n) => n.id === rows[0].id), 'old order alert hidden');
    await markRead(phone);
    assert.equal(await isRead(rows[0].id), false);
  });

  test('My orders: only those of the account signed in on the phone', async () => {
    const orderOf = async (alert: number) => Number((await pool.query(`SELECT data->>'order' AS id FROM notifications WHERE id = $1`, [alert])).rows[0].id);
    const get = (install: string, url: string) => app.inject({ method: 'GET', url, headers: { 'x-install-id': install } });
    const listed = async (install: string) => (await get(install, '/api/orders')).json().orders.map((o: { id: number }) => o.id) as number[];

    const phone = await newPhone(ACCOUNT_A);
    const a = await orderOf(await orderFromPhone(phone, ACCOUNT_A));
    const guest = await orderOf(await orderFromPhone(phone, null));
    assert.deepEqual(await listed(phone), [a], 'A sees its own order, not the guest one');
    assert.equal((await get(phone, `/api/orders/${a}`)).json().id, a);
    assert.equal((await get(phone, `/api/orders/${guest}`)).statusCode, 404);

    await signIn(phone, null);
    assert.deepEqual(await listed(phone), [], 'signed out');
    assert.equal((await get(phone, `/api/orders/${a}`)).statusCode, 404);

    await signIn(phone, ACCOUNT_B);
    const b = await orderOf(await orderFromPhone(phone, ACCOUNT_B));
    assert.deepEqual(await listed(phone), [b], 'B sees only its own');
    assert.equal((await get(phone, `/api/orders/${a}`)).statusCode, 404);

    const other = await newPhone(ACCOUNT_A);
    assert.deepEqual(await listed(other), [], 'another phone of A: only orders paid from that phone');
    await signIn(phone, ACCOUNT_A);
    assert.deepEqual(await listed(phone), [a], 'back for A');
  });

  /** Gives the phone a push token and no "do not disturb", so only the account rule decides. */
  async function allowPush(install: string, registeredMinutesAgo = 0) {
    await pool.query(
      `UPDATE devices SET push_token = $2, alert_prefs = COALESCE(alert_prefs, '{}') || '{"quietHours": false}',
         updated_at = now() - make_interval(mins => $3) WHERE install_id = $1`,
      [install, `ExponentPushToken[${install}]`, registeredMinutesAgo],
    );
  }
  async function pushed(id: number) {
    const log = { info() {}, warn() {}, error() {} } as unknown as Parameters<typeof sendPending>[0];
    await sendPending(log);
    return (await pool.query('SELECT status, error FROM notifications WHERE id = $1', [id])).rows[0] as { status: string; error: string | null };
  }

  test("order pushes: sent only while the order's account is signed in", async () => {
    const phone = await newPhone(ACCOUNT_A);
    await allowPush(phone);
    assert.equal((await pushed(await orderFromPhone(phone, ACCOUNT_A))).status, 'sent', 'A signed in');

    const toB = await orderFromPhone(phone, ACCOUNT_A);
    await signIn(phone, ACCOUNT_B);
    await allowPush(phone);
    assert.deepEqual(await pushed(toB), { status: 'skipped', error: 'order account not signed in' }, 'B signed in');
    assert.ok(!(await centre(phone)).some((n) => n.id === toB), 'hidden from B');

    await signIn(phone, ACCOUNT_A);
    assert.ok((await centre(phone)).some((n) => n.id === toB), 'in the centre when A signs back in');

    const signedOut = await orderFromPhone(phone, ACCOUNT_A);
    await signIn(phone, null);
    await allowPush(phone, 10);
    assert.equal((await pushed(signedOut)).status, 'skipped', 'signed out');
  });

  test("iPhone: the push carries the unread number for the app's icon; Android messages stay as before", async () => {
    for (const platform of ['ios', 'android']) {
      const phone = await newPhone(ACCOUNT_A);
      await allowPush(phone);
      await pool.query('UPDATE devices SET platform = $2 WHERE install_id = $1', [phone, platform]);
      await orderFromPhone(phone, ACCOUNT_A);
      await orderFromPhone(phone, ACCOUNT_A);
      const unread = (await centre(phone)).filter((n) => !n.readAt).length;
      const badges: unknown[] = [];
      await pool.query(`UPDATE notifications SET image = 'https://cdn.shopify.com/a.jpg' WHERE device_id = (SELECT id FROM devices WHERE install_id = $1)`, [phone]);
      const pictures: unknown[] = [];
      const log = { info: (m: { to?: string; badge?: number; image?: string; mutable?: boolean }) => m.to?.includes(phone) && badges.push(m.badge) && pictures.push([m.image, m.mutable]), warn() {}, error() {} };
      await sendPending(log as unknown as Parameters<typeof sendPending>[0]);
      assert.ok(badges.length >= 2 && unread >= 2);
      assert.ok(badges.every((b) => b === (platform === 'ios' ? unread : undefined)), `${platform}: ${badges}`);
      // The product picture: iPhones need the message marked as changeable, for the app's extension to add it.
      assert.deepEqual(pictures, badges.map(() => ['https://cdn.shopify.com/a.jpg', platform === 'ios' ? true : undefined]));
    }
  });

  test('iPhone: "New arrivals & deals" is off until the customer turns it on, and a choice is kept', async () => {
    const register = (install: string, platform: string) =>
      app.inject({ method: 'PUT', url: '/api/device', headers: { 'x-install-id': install }, payload: { platform, language: 'en', timezone: 'Asia/Seoul', customer: null } });
    const stored = async (install: string) => (await pool.query('SELECT alert_prefs FROM devices WHERE install_id = $1', [install])).rows[0].alert_prefs;
    const [iphone, android] = [crypto.randomUUID(), crypto.randomUUID()];
    installs.push(iphone, android);
    await register(iphone, 'ios');
    await register(android, 'android');
    assert.deepEqual(await stored(iphone), { promotions: false });
    assert.deepEqual(await stored(android), {});
    await app.inject({ method: 'PUT', url: '/api/preferences', headers: { 'x-install-id': iphone }, payload: { promotions: true } });
    await register(iphone, 'ios');
    assert.equal((await stored(iphone)).promotions, true);
  });

  test('order pushes: an app just launched waits to know who is signed in', async () => {
    const phone = await newPhone(ACCOUNT_A);
    const alert = await orderFromPhone(phone, ACCOUNT_A);
    await signIn(phone, null); // the launch, before a store page has loaded
    await allowPush(phone);
    assert.equal((await pushed(alert)).status, 'pending');
    await signIn(phone, ACCOUNT_A);
    await allowPush(phone);
    assert.equal((await pushed(alert)).status, 'sent');
  });

  test('order pushes: none for a guest order; other alerts do not need an account', async () => {
    const phone = await newPhone(null);
    await allowPush(phone);
    assert.equal((await pushed(await orderFromPhone(phone, null))).status, 'skipped');
    const { rows } = await pool.query(
      `INSERT INTO notifications (device_id, kind, title, body, data) VALUES ($1, 'back_in_stock', 'T', 'B', '{}') RETURNING id`,
      [await deviceId(phone)],
    );
    assert.equal((await pushed(rows[0].id)).status, 'sent');
  });

  test('skipped alerts: only those not sent because notifications are off are shown', async () => {
    const phone = await newPhone(null);
    const device = await deviceId(phone);
    const add = async (status: string, error: string | null) =>
      (await pool.query(
        `INSERT INTO notifications (device_id, kind, title, body, data, status, error) VALUES ($1, 'back_in_stock', 'T', 'B', '{}', $2, $3) RETURNING id`,
        [device, status, error],
      )).rows[0].id as number;
    const sent = await add('sent', null);
    const pending = await add('pending', null); // e.g. held by "do not disturb"
    const noToken = await add('skipped', 'no push token');
    const hidden = [
      await add('skipped', 'sold out again before this wave'),
      await add('skipped', 'product bought since'),
      await add('skipped', 'deadline passed'),
      await add('skipped', 'cap: one promotion a week'),
    ];
    const ids = (await centre(phone)).map((n) => n.id);
    for (const id of [sent, pending, noToken]) assert.ok(ids.includes(id), `shown: ${id}`);
    for (const id of hidden) assert.ok(!ids.includes(id), `hidden: ${id}`);

    await markRead(phone, hidden);
    for (const id of hidden) assert.equal(await isRead(id), false, '"mark as read" ignores hidden ones');
    await markRead(phone);
    for (const id of hidden) assert.equal(await isRead(id), false, '"mark all as read" ignores hidden ones');
    for (const id of [sent, pending, noToken]) assert.equal(await isRead(id), true);
  });
});
