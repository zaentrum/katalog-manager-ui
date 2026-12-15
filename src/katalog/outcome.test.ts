import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attempt, couldntLoad, failedAs, reasonOf, shownOf, submit, type Sink } from './outcome.ts';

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

// a sink that writes down what it was told
function sink(): Sink & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    clear: () => log.push('clear'),
    show: (done, text, details) => log.push(`show ${done} ${text} ${details ?? '-'}`),
    fail: (e, asked) => log.push(`fail ${e instanceof Error ? e.message : String(e)} ${asked ?? '-'}`),
  };
}

test('an action that was done is a toast with its words', async () => {
  const s = sink();
  assert.equal(await attempt(s, 'couldn’t retry Transcode', async () => ({ done: true, text: 'retried' })), true);
  assert.deepEqual(s.log, ['clear', 'show true retried -']);
});

test('an action that was not done is the banner asked, with the server’s words under details, never a toast', async () => {
  const s = sink();
  assert.equal(await attempt(s, 'couldn’t validate the title', async () => ({ done: false, text: 'validated', details: 'stale: the package is older' })), false);
  assert.deepEqual(s.log, ['clear', 'show false couldn’t validate the title stale: the package is older']);
});

test('an action that threw is the banner asked, with the error as it came', async () => {
  const s = sink();
  assert.equal(await attempt(s, 'couldn’t clear tmdb.api_key', async () => { throw new Error('katalog-manager 502'); }), false);
  assert.deepEqual(s.log, ['clear', 'fail katalog-manager 502 couldn’t clear tmdb.api_key']);
});

test('a dialog’s send closes it only where it was done: a thrown error and a not-done answer leave it open, as typed', async () => {
  const s = sink();
  let closed = 0;
  const close = () => closed++;
  assert.equal(await submit(s, 'couldn’t save the title', async () => { throw new Error('katalog-manager 502'); }, close), false);
  assert.equal(closed, 0);
  assert.deepEqual(s.log, ['clear', 'fail katalog-manager 502 couldn’t save the title']);
  assert.equal(await submit(sink(), 'couldn’t match the title', async () => ({ done: false, text: 'matched', details: 'not_found: no match' }), close), false);
  assert.equal(closed, 0);
  const ok = sink();
  assert.equal(await submit(ok, 'couldn’t save the title', async () => ({ done: true, text: 'saved' }), close), true);
  assert.equal(closed, 1);
  assert.deepEqual(ok.log, ['clear', 'show true saved -']);
});
