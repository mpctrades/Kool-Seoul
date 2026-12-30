// Alert switches of each followed artist and the K-pop API fields around them. The database part runs only with
// TEST_DATABASE_URL set to a local ks_app_dev or *_test database, never the live one (see notification-centre.test.ts).
// Uses throwaway installs and artists (random names, no push token) and deletes them at the end. Sends nothing.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, describe, test } from 'node:test';

import type { FastifyInstance } from 'fastify';

import { ARTIST_ALERT_KEYS, artistAlertsOf, DEFAULT_ARTIST_ALERTS, isMerch, switchForNewProduct } from './artist-alerts';
import { kpopProductMessage } from './messages';

test('artist alerts: all on by default, stored choices win, unknown keys and wrong types ignored', () => {
  assert.deepEqual(artistAlertsOf(null), DEFAULT_ARTIST_ALERTS);
  assert.ok(ARTIST_ALERT_KEYS.every((k) => DEFAULT_ARTIST_ALERTS[k]));
  assert.deepEqual(artistAlertsOf({ merch: false, other: false, releases: 'no' } as never), { ...DEFAULT_ARTIST_ALERTS, merch: false });
});

test('a new product answers to one switch: merch (lightsticks included) or releases', () => {
  const p = (title: string, ...tags: string[]) => ({ title, tags });
  assert.equal(switchForNewProduct(p('Mini Album', 'SM-Album', 'preorder')), 'releases');
  assert.equal(switchForNewProduct(p('Official Light Stick')), 'merch');
  assert.equal(switchForNewProduct(p('Ver. 2', 'SM-Lightstick')), 'merch');
  assert.equal(switchForNewProduct(p('Photo card holder', 'SM-Merch')), 'merch');
  assert.equal(switchForNewProduct(p('Keyring', 'SM-Goods', 'preorder')), 'merch');
  assert.equal(switchForNewProduct(p('Album + merch set', 'SM-Album', 'SM-Merch')), 'releases');
  assert.equal(isMerch(p('Something else')), false);
});

test('first-press gifts are promised for albums only', () => {
  assert.match(kpopProductMessage('G', 'Album', true, 'en').body, /first-press/);
  assert.doesNotMatch(kpopProductMessage('G', 'Keyring', true, 'en', true).body, /first-press/);
  assert.doesNotMatch(kpopProductMessage('G', 'キーリング', true, 'ja', true).body, /特典/);
});

const TEST_DB = process.env.TEST_DATABASE_URL;

function safeTestDatabase(url: string) {
  const u = new URL(url);
  const name = u.pathname.slice(1);
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname) && (name === 'ks_app_dev' || name.endsWith('_test'));
}

describe('artist alerts in the database', { skip: !TEST_DB ? 'TEST_DATABASE_URL not set' : false }, () => {
  let app: FastifyInstance;
  let pool: typeof import('./db').pool;
  let kpop: typeof import('./kpop');
  const installs: string[] = [];
  const artist = `TESTARTIST${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const other = `${artist}B`;
  let productId = 9_300_000_000_000 + Math.floor(Math.random() * 1_000_000);

  before(async () => {
    if (!safeTestDatabase(TEST_DB!)) throw new Error('TEST_DATABASE_URL must be a local ks_app_dev or *_test database');
    process.env.DATABASE_URL = TEST_DB;
    process.env.KPOP_ENABLED = '1';
    ({ pool } = await import('./db'));
    kpop = await import('./kpop');
    const { apiRoutes } = await import('./api');
    app = (await import('fastify')).default();
    await app.register(apiRoutes);
    await app.ready();
  });

  after(async () => {
    if (!pool) return;
    await pool.query('DELETE FROM devices WHERE install_id = ANY($1)', [installs]);
    await pool.query('DELETE FROM kpop_products WHERE group_key = ANY($1)', [[artist, other]]);
    await app?.close();
    await pool.end();
  });

  const call = (install: string, method: 'GET' | 'PUT' | 'PATCH', url: string, payload?: object) =>
    app.inject({ method, url, headers: { 'x-install-id': install }, ...(payload && { payload }) });

  async function newPhone(...follows: string[]) {
    const install = crypto.randomUUID();
    installs.push(install);
    const res = await call(install, 'PUT', '/api/device', { platform: 'ios', language: 'en', timezone: 'Asia/Seoul', customer: null });
    assert.equal(res.statusCode, 200);
    assert.equal((await call(install, 'PUT', '/api/kpop/follows', { groups: follows })).statusCode, 204);
    return install;
  }
  const setAlerts = (install: string, alerts: object, key = artist) => call(install, 'PATCH', `/api/kpop/follows/${key}/alerts`, alerts);
  const page = async (install: string, key = artist) => (await call(install, 'GET', `/api/kpop/groups/${key}`)).json();

  async function messages(install: string) {
    const { rows } = await pool.query(
      `SELECT n.id, n.kind, n.body, n.status, n.reason FROM notifications n JOIN devices d ON d.id = n.device_id WHERE d.install_id = $1 ORDER BY n.id`,
      [install],
    );
    return rows as { id: number; kind: string; body: string; status: string; reason: { products?: string[]; switches: string[] } }[];
  }

  const product = (title: string, tags: string[] = [], vendor = artist) => ({
    id: ++productId, handle: `test-${productId}`, title, vendor, product_type: '', tags, published_at: new Date().toISOString(),
    image: null, price: 2600, currency: 'USD', available: true,
  });

  async function store(p: ReturnType<typeof product>, end: string | null = null) {
    await pool.query(
      `INSERT INTO kpop_products (handle, product_id, group_key, vendor, title, tags, price, available, published_at, preorder_end, currency)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true, now(), $8, $9)`,
      [p.handle, p.id, kpop.groupKey(p.vendor), p.vendor, p.title, p.tags, p.price, end, p.currency],
    );
    return p.handle;
  }
  /** The shop's day (Seoul), `days` from today. */
  const day = (days: number) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);

  test('API: end of a pre-order and currency are added, the older fields are all still there', async () => {
    const soon = await store(product('Album A', ['preorder']), day(3));
    const today = await store(product('Album B', ['preorder']), day(0));
    const over = await store(product('Album C', ['preorder']), day(-1));
    const unknown = await store(product('Album D', ['preorder']));
    const phone = await newPhone(artist);

    const data = await page(phone);
    for (const f of ['key', 'name', 'image', 'followed', 'preorders', 'latest', 'lightsticks', 'concerts']) assert.ok(f in data, f);
    assert.equal(data.followed, true);
    assert.equal(data.currency, 'USD');
    const ends = Object.fromEntries(data.preorders.map((p: { handle: string; preorderEnd: string | null }) => [p.handle, p.preorderEnd]));
    assert.deepEqual(ends, { [soon]: day(3), [today]: day(0), [over]: null, [unknown]: null });
    for (const f of ['handle', 'title', 'image', 'price', 'available', 'preorder']) assert.ok(f in data.preorders[0], f);

    const list = (await call(phone, 'GET', '/api/kpop/groups')).json();
    assert.equal(list.currency, 'USD');
    const g = list.groups.find((x: { key: string }) => x.key === artist);
    assert.deepEqual(Object.keys(g).sort(), ['followed', 'image', 'key', 'latestAt', 'name', 'preorders', 'products']);
    const concerts = (await call(phone, 'GET', '/api/kpop/concerts')).json();
    assert.deepEqual(concerts, { currency: 'USD', concerts: [] });
  });

  test('release dates come from Shopify only: future pre-orders have one, a removed date goes, a failed read changes nothing', async () => {
    const [soon, out, none, normal] = [await store(product('Album E', ['preorder'])), await store(product('Album F', ['preorder'])),
      await store(product('Album G', ['preorder'])), await store(product('Album H'))];
    const phone = await newPhone();
    const real = globalThis.fetch;
    const token = process.env.SHOPIFY_ADMIN_TOKEN;
    process.env.SHOPIFY_ADMIN_TOKEN = 'test';
    let dates: Record<string, string | null> | null = {};
    // Two pages, as the shop answers for a long list.
    globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
      if (!dates) return new Response('', { status: 500 });
      const all = Object.entries(dates).map(([handle, value]) => ({ handle, metafield: value ? { value } : null }));
      const second = JSON.parse(String(init.body)).variables.after === 'next';
      return Response.json({ data: { products: { pageInfo: { hasNextPage: !second, endCursor: 'next' }, nodes: second ? all.slice(1) : all.slice(0, 1) } } });
    }) as typeof fetch;
    const shown = async () => {
      const data = await page(phone);
      return Object.fromEntries([...data.preorders, ...data.latest].filter((p: { handle: string }) => [soon, out, none, normal].includes(p.handle))
        .map((p: { handle: string; releaseDate: string | null }) => [p.handle, p.releaseDate]));
    };
    try {
      dates = { [soon]: day(12), [out]: day(0), [none]: null, [normal]: day(5) };
      await kpop.syncReleaseDates();
      const want = { [soon]: day(12), [out]: null, [none]: null, [normal]: null };
      assert.deepEqual(await shown(), want, 'as the website badge: tagged preorder and in the future');
      dates = null;
      await assert.rejects(kpop.syncReleaseDates());
      assert.deepEqual(await shown(), want);
      dates = { [soon]: null };
      await kpop.syncReleaseDates();
      assert.equal((await shown())[soon], null);
    } finally {
      globalThis.fetch = real;
      if (token === undefined) delete process.env.SHOPIFY_ADMIN_TOKEN;
      else process.env.SHOPIFY_ADMIN_TOKEN = token;
    }
  });

  test('switches: saved one by one, kept by the older "follows" call, forgotten when unfollowed', async () => {
    const phone = await newPhone(artist, other);
    assert.deepEqual((await page(phone)).alerts, DEFAULT_ARTIST_ALERTS);

    assert.deepEqual((await setAlerts(phone, { merch: false })).json(), { alerts: { ...DEFAULT_ARTIST_ALERTS, merch: false } });
    await setAlerts(phone, { backInStock: false });
    const both = { ...DEFAULT_ARTIST_ALERTS, merch: false, backInStock: false };
    await call(phone, 'PUT', '/api/kpop/follows', { groups: [artist, other] });
    assert.deepEqual((await page(phone)).alerts, both, 'the followed list sent again changes nothing');
    const { rows } = await pool.query(
      `SELECT f.alerts FROM kpop_follows f JOIN devices d ON d.id = f.device_id WHERE d.install_id = $1 AND f.group_key = $2`, [phone, other]);
    assert.deepEqual(rows[0].alerts, {}, 'the other artist is left alone');

    await call(phone, 'PUT', '/api/kpop/follows', { groups: [other] });
    assert.equal((await page(phone)).alerts, null);
    assert.equal((await setAlerts(phone, { merch: true })).statusCode, 404);
    await call(phone, 'PUT', '/api/kpop/follows', { groups: [artist, other] });
    assert.deepEqual((await page(phone)).alerts, DEFAULT_ARTIST_ALERTS);
  });

  test('wrong values and phones that are not registered are refused', async () => {
    const phone = await newPhone(artist);
    assert.equal((await setAlerts(phone, { merch: { a: 1 } })).statusCode, 400);
    assert.equal((await setAlerts(crypto.randomUUID(), { merch: false })).statusCode, 401);
    assert.deepEqual((await page(phone)).alerts, DEFAULT_ARTIST_ALERTS);
  });

  test('new products: each follower hears only about what they left on', async () => {
    const [all, noMerch, noReleases, neither, noKpop, stranger] = await Promise.all([
      newPhone(artist), newPhone(artist), newPhone(artist), newPhone(artist), newPhone(artist), newPhone(other)]);
    await setAlerts(noMerch!, { merch: false });
    await setAlerts(noReleases!, { releases: false });
    await setAlerts(neither!, { releases: false, merch: false });
    await pool.query(`UPDATE devices SET alert_prefs = (SELECT jsonb_object_agg(k, false) FROM unnest($2::text[]) k) WHERE install_id = $1`,
      [noKpop, (await import('./preferences')).PREF_KEYS]);

    const album = product('Mini Album', ['preorder', 'SM-Album']);
    const stick = product('Official Light Stick', ['SM-Lightstick']);
    await kpop.alertNewProducts([album, stick]);

    const [a] = await messages(all!);
    assert.deepEqual(a!.reason.products, [album.handle, stick.handle]);
    assert.match(a!.body, /2 products.*lightstick/);
    const m = await messages(noMerch!);
    assert.equal(m.length, 1);
    assert.equal(m[0]!.kind, 'kpop_preorder');
    assert.deepEqual(m[0]!.reason.products, [album.handle]);
    const r = await messages(noReleases!);
    assert.equal(r.length, 1);
    assert.equal(r[0]!.kind, 'kpop_release', 'the album pre-order is not mentioned');
    assert.deepEqual(r[0]!.reason.products, [stick.handle]);
    for (const p of [neither, noKpop, stranger]) assert.equal((await messages(p!)).length, 0);
  });

  test('back in stock and last day of a pre-order follow their own switch', async () => {
    const [on, off] = [await newPhone(artist), await newPhone(artist)];
    await setAlerts(off, { backInStock: false, preorderLastDay: false });
    await kpop.alertGroupRestocks([product('Official Light Stick')]);
    await store(product('Closing album', ['preorder']), day(0));
    await kpop.queuePreorderLastDay();
    await kpop.queuePreorderLastDay(); // told once
    const kinds = (await messages(on)).map((n) => n.kind);
    assert.equal(kinds.filter((k) => k === 'kpop_group_restock').length, 1);
    assert.ok(kinds.includes('kpop_preorder_last_day'));
    const bodies = (await messages(on)).filter((n) => n.kind === 'kpop_preorder_last_day').map((n) => n.body);
    assert.equal(new Set(bodies).size, bodies.length, 'no product told twice');
    assert.equal((await messages(off)).length, 0);
  });

  test('switching off drops the messages still waiting, but not those another switch is behind', async () => {
    const phone = await newPhone(artist, other);
    await kpop.alertNewProducts([product('Keyring', ['SM-Merch'])]);
    await kpop.alertNewProducts([product('Album', ['SM-Album']), product('Pouch', ['SM-Merch'])]);
    await kpop.alertNewProducts([product('Pouch', ['SM-Merch'], other)]);
    await setAlerts(phone, { merch: false });
    assert.deepEqual((await messages(phone)).map((n) => n.status), ['skipped', 'pending', 'pending']);
    const centre = (await call(phone, 'GET', '/api/notifications')).json().notifications;
    assert.equal(centre.length, 2, 'dropped ones are not shown in the notification centre');
    await setAlerts(phone, { releases: false });
    assert.deepEqual((await messages(phone)).map((n) => n.status), ['skipped', 'skipped', 'pending']);
  });
});
