import assert from 'node:assert/strict';
import test from 'node:test';

import { groupKey } from './kpop';

test('one group per artist whatever the capitals, spaces and punctuation', () => {
  for (const v of ['Son Tae-jin', 'SON TAE JIN', 'Son Tae Jin', ' son tae-jin ']) assert.equal(groupKey(v), 'SONTAEJIN');
  assert.equal(groupKey("Girls' Generation"), groupKey('GIRLS GENERATION'));
  assert.equal(groupKey('K-POP DEMON HUNTERS'), groupKey('KPop Demon Hunters'));
  assert.equal(groupKey('XIA (Kim Jun Su)'), groupKey('XIA (Kim Junsu)'));
  assert.equal(groupKey('B.The.Hood'), groupKey('B the Hood'));
});

test('Korean letters and other groups are kept apart', () => {
  assert.equal(groupKey('태연'), '태연');
  assert.notEqual(groupKey('TAEYEON'), groupKey('TAEYONG'));
  assert.equal(groupKey('...'), '...'); // nothing but punctuation: keep the name
});
