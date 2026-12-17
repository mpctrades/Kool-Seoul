import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';

import { appSecret, MAX_AGE_S, MAX_FUTURE_S, verifyCustomerLink } from './customer-link';

const SECRET = 'test-secret';
const NOW = 1_800_000_000;

function signed(customerId: string, ts: number, secret = SECRET) {
  return { customerId, ts, sig: crypto.createHmac('sha256', secret).update(`${customerId}:${ts}`).digest('hex') };
}

test('spike 1: a fresh, correctly signed customer message passes', () => {
  assert.equal(verifyCustomerLink(signed('7001234567890', NOW - 60), SECRET, NOW), true);
});

test('spike 1: a wrong secret, a changed field or a short sig fails', () => {
  assert.equal(verifyCustomerLink(signed('7001234567890', NOW, 'other-secret'), SECRET, NOW), false);
  assert.equal(verifyCustomerLink({ ...signed('7001234567890', NOW), customerId: '7001234567891' }, SECRET, NOW), false);
  assert.equal(verifyCustomerLink({ ...signed('7001234567890', NOW), sig: 'abc' }, SECRET, NOW), false);
  assert.equal(verifyCustomerLink({ ...signed('7001234567890', NOW), customerId: 'DROP TABLE' }, SECRET, NOW), false);
});

test('spike 1: stale or future timestamps fail (24 h back, 5 min forward)', () => {
  assert.equal(verifyCustomerLink(signed('7', NOW - MAX_AGE_S - 1), SECRET, NOW), false);
  assert.equal(verifyCustomerLink(signed('7', NOW - MAX_AGE_S + 60), SECRET, NOW), true);
  assert.equal(verifyCustomerLink(signed('7', NOW + MAX_FUTURE_S + 1), SECRET, NOW), false);
  assert.equal(verifyCustomerLink(signed('7', NOW + 60), SECRET, NOW), true);
});

test('spike 1: no server secret configured = never links', () => {
  assert.equal(verifyCustomerLink(signed('7', NOW, ''), '', NOW), false);
});

test('secret: APP_SECRET, else the older MPC_APP_SECRET', () => {
  const saved = { a: process.env.APP_SECRET, m: process.env.MPC_APP_SECRET };
  try {
    delete process.env.APP_SECRET;
    process.env.MPC_APP_SECRET = 'old';
    assert.equal(appSecret(), 'old');
    process.env.APP_SECRET = 'new';
    assert.equal(appSecret(), 'new');
  } finally {
    if (saved.a === undefined) delete process.env.APP_SECRET; else process.env.APP_SECRET = saved.a;
    if (saved.m === undefined) delete process.env.MPC_APP_SECRET; else process.env.MPC_APP_SECRET = saved.m;
  }
});
