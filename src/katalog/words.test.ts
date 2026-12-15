import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PARTLY_REENCODED, TOASTS, couldnt, enrichAnswer, packageAnswer, retryAnswer, validateAnswer } from './words.ts';

test('a toast is one or two words, lower case, no dash and no sentence', () => {
  for (const w of Object.values(TOASTS)) {
    assert.match(w, /^[a-z-]+( [a-z-]+)?$/, w);
    assert.doesNotMatch(w, / [—–-] |[.:]/, w);
  }
  assert.equal(Object.values(TOASTS).length, new Set(Object.values(TOASTS)).size);
});

test('a banner says the action and the thing', () => {
  assert.equal(couldnt('retry', 'Transcode'), 'couldn’t retry Transcode');
  assert.equal(couldnt('clear', 'tmdb.api_key'), 'couldn’t clear tmdb.api_key');
});

test('only a status "done" enriched or matched a title', () => {
  assert.equal(enrichAnswer({ status: 'done', message: 'ok' }, 'enriched').done, true);
  for (const status of ['failed', 'not_found', 'skipped', 'FAILED']) assert.equal(enrichAnswer({ status }, 'enriched').done, false, status);
  assert.deepEqual(enrichAnswer({ status: 'failed', message: 'item not found' }, 'enriched'), { done: false, text: 'enriched', details: 'failed: item not found' });
});

test('a title that validates has the code ok; any other code is a finding, not a toast', () => {
  assert.equal(validateAnswer({ code: 'ok', message: 'fine' }).done, true);
  assert.equal(validateAnswer({ code: 'series', message: '8 episodes' }).done, true);
  for (const code of ['FAIL', 'stale', 'lost', 'no_package', 'findings']) assert.equal(validateAnswer({ code, message: 'm' }).done, false, code);
  assert.equal(validateAnswer({ code: 'FAIL', message: 'a file is missing' }).details, 'FAIL: a file is missing');
});

test('a retry that did not take says why under details', () => {
  assert.deepEqual(retryAnswer(false, 'the step is running'), { done: false, text: 'retried', details: 'the step is running' });
  assert.deepEqual(retryAnswer(true, ''), { done: true, text: 'retried', details: null });
});

test('packaging is queued, or already under way', () => {
  assert.equal(packageAnswer({ alreadyActive: true }).text, 'already packaging');
  assert.equal(packageAnswer({ alreadyActive: false }).text, 'packaging');
  assert.equal(packageAnswer({}).done, true);
});

test('a series validates only where no episode is wrong; the rollup is its details', () => {
  const finding = (code: string, message: string) => ({ code, message });
  const clean = [finding('episodes', '4'), finding('ok', '4'), finding('retired', '0'), finding('no_package', '0'), finding('stale', '0'), finding('source_missing', '0'), finding('lost', '0'), finding('codec_mismatch', '0'), finding('with_findings', '0')];
  assert.equal(validateAnswer({ code: 'series', message: '4 ok', findings: clean }).done, true);
  // retired is not a fault
  assert.equal(validateAnswer({ code: 'series', message: 'm', findings: [finding('retired', '2'), finding('ok', '2')] }).done, true);
  for (const bad of ['no_package', 'stale', 'source_missing', 'lost', 'codec_mismatch', 'with_findings']) {
    const a = validateAnswer({ code: 'series', message: '3 ok, 1 stale (of 4 episodes)', findings: [finding('ok', '3'), finding(bad, '1')] });
    assert.equal(a.done, false, bad);
    assert.equal(a.details, 'series: 3 ok, 1 stale (of 4 episodes)');
  }
  // a series with no findings given (an older server) is as before
  assert.equal(validateAnswer({ code: 'series', message: 'm' }).done, true);
});

test('the partly re-encoded banner is a fixed term', () => {
  assert.equal(PARTLY_REENCODED, 're-encode partly started');
});
