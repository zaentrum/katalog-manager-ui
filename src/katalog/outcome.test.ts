import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attempt, causeFacts, couldntLoad, failedAs, reasonOf, shownOf, submit, type Sink } from './outcome.ts';

test('what an action did is a toast; what it couldn’t do a banner', () => {
  assert.deepEqual(shownOf(true, 'Scan started'), { toast: 'Scan started', banner: null });
  assert.deepEqual(shownOf(false, 'nothing to retry'), { toast: null, banner: { text: 'nothing to retry', details: null } });
});

test('an action that failed on its way: what was asked, the cause as a term and the server’s words under details', () => {
  assert.deepEqual(failedAs('couldn’t start the scan', new Error('katalog-manager 502')), {
    text: 'couldn’t start the scan',
    details: null,
    facts: [
      { name: 'cause', value: 'server problem' },
      { name: 'details', value: 'HTTP 502' },
    ],
  });
  assert.deepEqual(failedAs('couldn’t save the title', new Error('pq: duplicate key')).facts, [
    { name: 'cause', value: 'server problem' },
    { name: 'details', value: 'pq: duplicate key' },
  ]);
  assert.deepEqual(failedAs(null, new Error('step is running')), { text: 'step is running', details: null });
});

test('why a read or an action failed: one term of the fixed list, never a sentence; the server’s words for details', () => {
  const TERMS = ['server not reachable', 'server busy', 'server problem', 'rejected', 'not allowed', 'not found', 'server too old'];
  assert.equal(reasonOf('katalog-manager 502').reason, 'server problem');
  assert.equal(reasonOf('katalog-manager 500').reason, 'server problem');
  assert.equal(reasonOf('katalog-manager 502').details, 'HTTP 502');
  assert.equal(reasonOf('katalog-manager 429').reason, 'server busy');
  assert.equal(reasonOf('katalog-manager 408').reason, 'server not reachable');
  assert.equal(reasonOf('katalog-manager 400').reason, 'rejected');
  assert.equal(reasonOf('katalog-manager 404').reason, 'not found');
  assert.equal(reasonOf('katalog-manager 403').reason, 'not allowed');
  assert.equal(reasonOf('Failed to fetch').reason, 'server not reachable');
  assert.equal(reasonOf('Cannot query field "x" on type "Query".').reason, 'rejected');
  assert.equal(reasonOf('pq: connection refused').reason, 'server problem');
  assert.equal(reasonOf('katalog-manager 403').allowed, false);
  assert.equal(reasonOf('katalog-manager 404').allowed, true);
  for (const m of ['katalog-manager 502', 'katalog-manager 429', 'katalog-manager 400', 'katalog-manager 404', 'katalog-manager 403', 'Failed to fetch', 'x']) {
    assert.ok(TERMS.includes(reasonOf(m).reason), m);
    assert.doesNotMatch(reasonOf(m).reason, /[.,;]/, m);
  }
});

test('the cause and the details are two facts; no details, no fact', () => {
  assert.deepEqual(causeFacts('katalog-manager 429'), [
    { name: 'cause', value: 'server busy' },
    { name: 'details', value: 'HTTP 429' },
  ]);
  assert.deepEqual(causeFacts('  '), [{ name: 'cause', value: 'server problem' }]);
});

test('a view that couldn’t load says what, and why', () => {
  assert.deepEqual(couldntLoad('the scans', 'katalog-manager 503'), { title: 'couldn’t load the scans', reason: 'server problem', details: 'HTTP 503' });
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

test('a dialog left while its send runs: a failure goes to the page, a success is a toast and closes', async () => {
  let open = true;
  const dialog = sink();
  const page = sink();
  const away = { open: () => open, page };
  const slowFail = async () => {
    open = false;
    throw new Error('katalog-manager 502');
  };
  assert.equal(await submit(dialog, 'couldn’t save the title', slowFail, () => {}, away), false);
  assert.deepEqual(dialog.log, ['clear']);
  assert.deepEqual(page.log, ['fail katalog-manager 502 couldn’t save the title']);
  // not done, the dialog left: the page says it too
  open = true;
  const d2 = sink();
  const p2 = sink();
  await submit(d2, 'couldn’t match the title', async () => { open = false; return { done: false, text: 'matched', details: 'not_found: no match' }; }, () => {}, { open: () => open, page: p2 });
  assert.deepEqual(d2.log, ['clear']);
  assert.deepEqual(p2.log, ['show false couldn’t match the title not_found: no match']);
  // the dialog still open: the failure stays in it, nothing on the page
  open = true;
  const d3 = sink();
  const p3 = sink();
  await submit(d3, 'couldn’t save the title', async () => { throw new Error('katalog-manager 502'); }, () => {}, { open: () => open, page: p3 });
  assert.deepEqual(d3.log, ['clear', 'fail katalog-manager 502 couldn’t save the title']);
  assert.deepEqual(p3.log, []);
  // done after the dialog was left: the toast, and close is called
  let closed = 0;
  const d4 = sink();
  open = false;
  assert.equal(await submit(d4, 'couldn’t save the title', async () => ({ done: true, text: 'saved' }), () => closed++, { open: () => open, page: sink() }), true);
  assert.deepEqual(d4.log, ['clear', 'show true saved -']);
  assert.equal(closed, 1);
});
