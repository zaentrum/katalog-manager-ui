import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FAILED_SHOWN, RETRY_TERMS, countsOf, handedRules, latestFailed, checkFinished, nothingToFix, retryLabel, retryStepLabel, retryTerm, ruleRows, rulesHandOver } from './attention.ts';
import type { ComplianceSummary } from './compliance.ts';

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

test('a retry button is named after the step and the title it retries, the visible word first', () => {
  assert.equal(retryLabel({ step: 'transcode', itemTitle: 'Dunmarch' }), 'retry transcode, Dunmarch');
  assert.match(retryLabel({ step: 'transcode', itemTitle: 'Pilot', seriesTitle: 'Dunmarch', seasonNumber: 1, episodeNumber: 2 }), /^retry transcode, Dunmarch, S01E02, Pilot$/);
  // two movies of one title
  assert.equal(retryLabel({ step: 'transcode', itemTitle: 'A', itemType: 'movie', year: 2004 }), 'retry transcode, A, 2004');
  assert.notEqual(retryLabel({ step: 'transcode', itemTitle: 'A', itemType: 'movie', year: 2004 }), retryLabel({ step: 'transcode', itemTitle: 'A', itemType: 'movie', year: 2019 }));
  // two rows never share a name
  assert.notEqual(retryLabel({ step: 'transcode', itemTitle: 'A' }), retryLabel({ step: 'package', itemTitle: 'A' }));
  assert.notEqual(retryLabel({ step: 'transcode', itemTitle: 'A' }), retryLabel({ step: 'transcode', itemTitle: 'B' }));
});

test('the automatic retry is one term of a fixed list; the next try is a date in a column of its own', () => {
  const NOW = Date.parse('2026-12-15T10:00:00Z');
  const at = (s: number) => new Date(NOW + s * 1000).toISOString();
  assert.deepEqual(retryTerm({ failures: 1, nextRetryAt: at(600) }, 3, NOW), { state: 'information', text: 'waiting' });
  assert.deepEqual(retryTerm({ failures: 1, nextRetryAt: at(-5) }, 3, NOW), { state: 'information', text: 'due' });
  assert.deepEqual(retryTerm({ failures: 3, nextRetryAt: null }, 3, NOW), { state: 'neutral', text: 'none left' });
  assert.deepEqual(retryTerm({ failures: 1, nextRetryAt: null }, 3, NOW), { state: 'neutral', text: 'not planned' });
  assert.deepEqual(retryTerm({ failures: 4, nextRetryAt: null }, null, NOW), { state: 'neutral', text: 'not planned' });
  // a next try that can't be read is not due yet: it waits
  assert.deepEqual(retryTerm({ failures: 1, nextRetryAt: 'soon' }, 3, NOW), { state: 'information', text: 'waiting' });
  for (const s of [at(600), at(-5), null]) assert.ok(RETRY_TERMS.includes(retryTerm({ failures: 3, nextRetryAt: s }, 3, NOW).text));
});

test('the rules’ table: every rule the check holds the titles against, in the rules view’s order, a zero as 0', () => {
  const row = (rule: ComplianceSummary['rule'], titles: number, evaluated = true): ComplianceSummary => ({ rule, titles, packageBytes: 0, estimatedBytes: null, withoutEstimate: 0, evaluated });
  const rows = ruleRows([row('OVER_BITRATE_CAP', 189), row('NOT_PACKAGED', 9), row('NO_SURROUND', 0), row('OVER_SIZE_CAP', 5, false)]);
  assert.deepEqual(rows, [
    { rule: 'NOT_PACKAGED', name: 'not packaged', titles: 9 },
    { rule: 'OVER_BITRATE_CAP', name: 'bit rate > cap', titles: 189 },
    { rule: 'NO_SURROUND', name: 'no surround', titles: 0 },
  ]);
  assert.deepEqual(ruleRows([]), []);
});

test('a retry button on a title’s own page is named by its step', () => {
  assert.equal(retryStepLabel('transcode'), 'retry transcode');
  assert.notEqual(retryStepLabel('transcode'), retryStepLabel('package'));
});

test('a check has finished once a time seen before gives way to another', () => {
  assert.equal(checkFinished(undefined, '2026-12-15T00:00:00Z'), false);
  assert.equal(checkFinished('2026-12-15T00:00:00Z', '2026-12-15T00:00:00Z'), false);
  assert.equal(checkFinished('2026-12-15T00:00:00Z', '2026-12-15T01:00:00Z'), true);
  assert.equal(checkFinished(null, '2026-12-15T01:00:00Z'), true);
  assert.equal(checkFinished('2026-12-15T00:00:00Z', undefined), false);
});
