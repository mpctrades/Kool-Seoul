// "Delete my account" of the iPhone app against a real PostgreSQL database and a pretend Shopify (no network).
// Runs only with TEST_DATABASE_URL set to a local ks_app_dev or *_test database, never the live one.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';

import type { FastifyInstance } from 'fastify';

const TEST_DB = process.env.TEST_DATABASE_URL;
function safeTestDatabase(url: string) {
  const u = new URL(url);
  const name = u.pathname.slice(1);
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname) && (name === 'ks_app_dev' || name.endsWith('_test'));
}
const SECRET = 'erasure-test-secret';
const [A, B] = [9_200_000_000_001, 9_200_000_000_002];

describe('delete my account', { skip: !TEST_DB ? 'TEST_DATABASE_URL not set' : false }, () => {
  let app: FastifyInstance;
  let pool: typeof import('./db').pool;
  const installs: string[] = [];
  const realFetch = globalThis.fetch;
  /** Customers Shopify was asked to erase. */
  let erased: string[] = [];
  let refuse = false;
  let orders: string[] = [];

  before(async () => {
    if (!safeTestDatabase(TEST_DB!)) throw new Error('TEST_DATABASE_URL must be a local ks_app_dev or *_test database');
    Object.assign(process.env, { DATABASE_URL: TEST_DB, APP_SECRET: SECRET, ACCOUNT_ERASURE: '1', SHOPIFY_ADMIN_TOKEN: 'test' });
    globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
      const { query, variables } = JSON.parse(String(init.body));
      if (query.includes('OpenOrders')) {
        assert.equal(variables.q, `customer_id:${A} AND status:open`);
        return Response.json({ data: { orders: { nodes: orders.map((s) => ({ displayFulfillmentStatus: s })) } } });
      }
      assert.match(query, /customerRequestDataErasure/);
      if (refuse) return Response.json({ data: { customerRequestDataErasure: { customerId: null, userErrors: [{ message: 'no', code: 'DOES_NOT_EXIST' }] } } });
      erased.push(variables.customerId);
      return Response.json({ data: { customerRequestDataErasure: { customerId: variables.customerId, userErrors: [] } } });
    }) as typeof fetch;
    ({ pool } = await import('./db'));
    app = (await import('fastify')).default();
    await app.register((await import('./api')).apiRoutes);
    await app.ready();
  });
  beforeEach(() => { erased = []; refuse = false; orders = []; process.env.ACCOUNT_ERASURE = '1'; });
  after(async () => {
    globalThis.fetch = realFetch;
    if (!pool) return;
    await pool.query('DELETE FROM devices WHERE install_id = ANY($1)', [installs]);
    await pool.query('DELETE FROM customers WHERE id = ANY($1)', [[A, B]]);
    await pool.query('DELETE FROM gdpr_requests WHERE customer_id = ANY($1)', [[A, B]]);
    await app.close();
    await pool.end();
  });

  const call = (install: string, method: 'GET' | 'POST' | 'DELETE' | 'PUT', url: string, payload?: object) =>
    app.inject({ method, url, headers: { 'x-install-id': install }, ...(payload && { payload }) });
  /** A page signed by the shop, written `ago` seconds ago. */
  function link(id: number, ago = 0) {
    const ts = Math.floor(Date.now() / 1000) - ago;
    return { customerId: String(id), ts, sig: crypto.createHmac('sha256', SECRET).update(`${id}:${ts}`).digest('hex') };
  }
  async function register(install: string, customer: object | null) {
    assert.equal((await call(install, 'PUT', '/api/device', { platform: 'ios', language: 'en', customer })).statusCode, 200);
  }
  async function phone(id: number | null) {
    const install = crypto.randomUUID();
    installs.push(install);
    await register(install, id ? link(id) : null);
    return install;
  }
  const start = async (install: string) => (await call(install, 'POST', '/api/account/erasure', {})).json();
  const confirm = async (install: string, requestId: string) => (await call(install, 'POST', '/api/account/erasure/confirm', { requestId })).statusCode;
  /** The next page is written at least a second after the sign-out, as a real sign-in with a code is. */
  const later = () => new Promise((r) => setTimeout(r, 1100));

  test('sign out, sign in again, confirm: Shopify is asked once, and this server forgets the customer on every phone', async () => {
    const [install, tablet] = [await phone(A), await phone(A)];
    orders = ['UNFULFILLED', 'FULFILLED'];
    const { requestId, openOrders } = await start(install);
    assert.equal(openOrders, 1, 'one order is still to be sent');
    await register(install, null);
    await later();
    await register(install, link(A));
    assert.equal(await confirm(tablet, requestId), 403, 'not from another phone');
    assert.deepEqual(await Promise.all([confirm(install, requestId), confirm(install, requestId)]).then((r) => r.sort()), [200, 403]);
    assert.deepEqual(erased, [`gid://shopify/Customer/${A}`]);
    const { rows } = await pool.query('SELECT customer_id FROM devices WHERE install_id = ANY($1)', [[install, tablet]]);
    assert.deepEqual(rows, [{ customer_id: null }, { customer_id: null }]);
    assert.equal((await pool.query('SELECT 1 FROM customers WHERE id = $1', [A])).rowCount, 0);
    const log = (await pool.query('SELECT topic, email FROM gdpr_requests WHERE customer_id = $1 ORDER BY topic', [A])).rows;
    assert.deepEqual(log, [{ topic: 'app/account_erasure', email: null }, { topic: 'customers/redact', email: null }]);
  });

  test('nothing is erased without a new sign-in', async () => {
    const install = await phone(A);
    const { requestId } = await start(install);
    assert.equal(await confirm(install, requestId), 403, 'still signed in from before');
    await register(install, link(A));
    assert.equal(await confirm(install, requestId), 403, 'never signed out');
    await register(install, null);
    assert.equal(await confirm(install, requestId), 403, 'signed out');
    await register(install, link(A, 60));
    assert.equal(await confirm(install, requestId), 403, 'a page from before the sign-out');
    await register(install, { ...link(A), sig: '0'.repeat(64) });
    assert.equal(await confirm(install, requestId), 403, 'a false signature');
    assert.equal(await confirm(install, crypto.randomUUID()), 403, 'another request');
    assert.deepEqual(erased, []);
  });

  test('another account ends the request, and so does time or "cancel"', async () => {
    const install = await phone(A);
    let { requestId } = await start(install);
    await register(install, null);
    await later();
    await register(install, link(B));
    assert.equal(await confirm(install, requestId), 403);
    await register(install, link(A));
    assert.equal(await confirm(install, requestId), 403);

    ({ requestId } = await start(install));
    await register(install, null);
    await later();
    await register(install, link(A));
    await pool.query(`UPDATE account_erasures SET created_at = now() - interval '21 minutes' WHERE request_id = $1`, [requestId]);
    assert.equal(await confirm(install, requestId), 403, 'too late');
    ({ requestId } = await start(install));
    assert.equal((await call(install, 'DELETE', '/api/account/erasure')).statusCode, 204);
    assert.equal(await confirm(install, requestId), 403, 'cancelled');
    assert.deepEqual(erased, []);
  });

  test('Shopify refuses: the app is told, and nothing is forgotten here', async () => {
    const install = await phone(A);
    const { requestId } = await start(install);
    await register(install, null);
    await later();
    await register(install, link(A));
    refuse = true;
    assert.equal(await confirm(install, requestId), 502);
    assert.equal((await pool.query('SELECT customer_id FROM devices WHERE install_id = $1', [install])).rows[0].customer_id, A);
    refuse = false;
    assert.equal(await confirm(install, requestId), 200, 'can be tried again');
  });

  test('signed out, or switched off: not offered', async () => {
    assert.equal((await call(await phone(null), 'POST', '/api/account/erasure', {})).statusCode, 409);
    const install = await phone(A);
    assert.equal((await call(install, 'GET', '/api/account/erasure')).statusCode, 200);
    delete process.env.ACCOUNT_ERASURE;
    for (const [m, u] of [['GET', ''], ['POST', ''], ['POST', '/confirm']] as const) assert.equal((await call(install, m, `/api/account/erasure${u}`, m === 'POST' ? {} : undefined)).statusCode, 404);
    assert.deepEqual(erased, []);
  });
});
