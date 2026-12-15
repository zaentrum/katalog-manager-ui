import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOASTS, couldnt, enrichAnswer, packageAnswer, retryAnswer, validateAnswer } from './words.ts';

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
