import assert from 'node:assert/strict';
import { test } from 'node:test';
import { couldntLoad, failedAs, reasonOf, shownOf } from './outcome.ts';

test('what an action did is a toast; what it couldn’t do a banner', () => {
  assert.deepEqual(shownOf(true, 'Scan started'), { toast: 'Scan started', banner: null });
  assert.deepEqual(shownOf(false, 'nothing to retry'), { toast: null, banner: { text: 'nothing to retry', details: null } });
});

test('an action that failed on its way: its sentence, the server’s words under details', () => {
  assert.deepEqual(failedAs('Couldn’t start the scan.', new Error('katalog-manager 502')), { text: 'Couldn’t start the scan.', details: 'katalog-manager 502' });
  assert.deepEqual(failedAs(null, new Error('step is running')), { text: 'step is running', details: null });
});

test('why a read failed, by its cause', () => {
  assert.equal(reasonOf('katalog-manager 502').reason, 'The server ran into a problem.');
  assert.equal(reasonOf('katalog-manager 502').details, 'HTTP 502');
  assert.equal(reasonOf('katalog-manager 429').reason, 'The server is busy.');
  assert.equal(reasonOf('katalog-manager 400').reason, 'The server didn’t accept the request. Check for an app update.');
  assert.equal(reasonOf('Failed to fetch').reason, 'Can’t reach the server.');
  assert.equal(reasonOf('Cannot query field "x" on type "Query".').reason, 'The server didn’t accept the request. Check for an app update.');
  assert.equal(reasonOf('katalog-manager 403').allowed, false);
});

test('a view that couldn’t load says what, and why', () => {
  assert.deepEqual(couldntLoad('the scans', 'katalog-manager 503'), { title: 'couldn’t load the scans', reason: 'The server ran into a problem.', details: 'HTTP 503' });
  assert.equal(couldntLoad('the settings', 'katalog-manager 403').title, 'you don’t have access to this');
});
