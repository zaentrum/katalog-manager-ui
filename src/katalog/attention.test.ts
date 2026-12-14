import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FAILED_SHOWN, countsOf, handedRules, latestFailed, nothingToFix, rulesHandOver } from './attention.ts';

test('the counts of needs attention, each part apart; a part not answered couldn’t be read', () => {
  assert.deepEqual(countsOf({ processingOverview: { failedTotal: 2 }, libraryCompliance: { matching: { titles: 10 } } }), { failed: 2, breaking: 10 });
  assert.deepEqual(countsOf({ processingOverview: { failedTotal: 0 }, libraryCompliance: null }), { failed: 0, breaking: null });
  assert.deepEqual(countsOf(null), { failed: null, breaking: null });
});

test('the failed steps: the latest first, the first ten', () => {
  const step = (id: string, failedAt: string | null) => ({ id, failedAt });
  const many = Array.from({ length: 14 }, (_, i) => step(`s${i}`, new Date(Date.UTC(2026, 11, 1, i)).toISOString()));
  const shown = latestFailed([step('none', null), ...many]);
  assert.equal(FAILED_SHOWN, 10);
  assert.equal(shown.length, 10);
  assert.deepEqual(shown.slice(0, 3).map((s) => s.id), ['s13', 's12', 's11']);
  assert.deepEqual(latestFailed([step('none', null), step('a', '2026-12-01T00:00:00Z')]).map((s) => s.id), ['a', 'none']);
});

test('nothing to fix once both parts have come and hold nothing', () => {
  assert.equal(nothingToFix(0, 0), true);
  assert.equal(nothingToFix(0, 3), false);
  assert.equal(nothingToFix(null, 0), false);
  assert.equal(nothingToFix(undefined, 0), false);
});

test('a rule pressed in needs attention opens rules with that rule’s filter set', () => {
  assert.deepEqual(handedRules(rulesHandOver('NO_SURROUND')), ['NO_SURROUND']);
  assert.equal(handedRules(null), null);
  assert.equal(handedRules({ deleted: 1 }), null);
  assert.equal(handedRules({ rules: [1] }), null);
});
