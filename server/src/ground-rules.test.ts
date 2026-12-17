import assert from 'node:assert/strict';
import { test } from 'node:test';

import { decide, nextMorning, priorityOf, startOfLocalDay, type Candidate } from './ground-rules';

const at = (h: number) => new Date(Date.UTC(2026, 9, 20, h));
const c = (id: number, kind: Candidate['kind'], createdAt = at(9), family?: string): Candidate => ({ id, kind, createdAt, family });
const actions = (d: ReturnType<typeof decide>) => Object.fromEntries(d.map((x) => [x.id, x.action === 'skip' ? `skip: ${x.reason}` : x.action]));

test('cap: 2 commercial a day, service never counts, restock before promotion', () => {
  const d = decide([c(1, 'brand_promotion'), c(2, 'order_update'), c(3, 'kpop_release'), c(4, 'back_in_stock')], { commercialToday: 0, promotionsThisWeek: 0 }, at(10));
  assert.deepEqual(actions(d), { 2: 'send', 4: 'send', 3: 'send', 1: 'defer' });
});

test('cap already reached today: commercial waits, service goes', () => {
  const d = decide([c(1, 'price_drop'), c(2, 'preorder_shipped')], { commercialToday: 2, promotionsThisWeek: 0 }, at(10));
  assert.deepEqual(actions(d), { 2: 'send', 1: 'defer' });
});

test('one promotion a week; a deals manual message counts as one', () => {
  assert.deepEqual(actions(decide([c(1, 'brand_promotion')], { commercialToday: 0, promotionsThisWeek: 1 })), { 1: 'skip: cap: one promotion a week' });
  assert.deepEqual(actions(decide([c(1, 'manual', at(9), 'deals'), c(2, 'promotion')], { commercialToday: 0, promotionsThisWeek: 0 })), {
    1: 'send',
    2: 'skip: cap: one promotion a week',
  });
  assert.deepEqual(actions(decide([c(1, 'manual', at(9), 'kpop')], { commercialToday: 0, promotionsThisWeek: 1 })), { 1: 'send' });
});

test('held messages expire after 48 h', () => {
  const old = new Date(at(10).getTime() - 49 * 3600_000);
  assert.deepEqual(actions(decide([c(1, 'new_variant', old)], { commercialToday: 2, promotionsThisWeek: 0 }, at(10))), { 1: 'skip: cap: too old after waiting' });
});

test('priorities', () => {
  assert.ok(priorityOf('order_update') < priorityOf('back_in_stock'));
  assert.ok(priorityOf('back_in_stock') < priorityOf('price_drop'));
  assert.ok(priorityOf('price_drop') < priorityOf('brand_promotion'));
});

test('next morning and start of day in the customer time zone', () => {
  // 21:00 in Paris (UTC+2 on 20 Oct) → 08:00 Paris the next day = 06:00 UTC.
  assert.equal(nextMorning('Europe/Paris', new Date('2026-10-20T19:00:00Z')).toISOString(), '2026-10-21T06:00:00.000Z');
  assert.equal(startOfLocalDay('Europe/Paris', new Date('2026-10-20T19:00:00Z')).toISOString(), '2026-10-19T22:00:00.000Z');
  // Half-hour zone: Kolkata is UTC+5:30.
  assert.equal(nextMorning('Asia/Kolkata', new Date('2026-10-20T10:00:00Z')).toISOString(), '2026-10-21T02:30:00.000Z');
});
