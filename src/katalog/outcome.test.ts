import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SendGates, attempt, causeFacts, couldntLoad, failedAs, failureText, pageFor, reasonOf, shownOf, sinkFor, submit, type Sink } from './outcome.ts';
import { loadFailure, staleFacts } from './compliance.ts';
import { reaching } from '../lib/errors.ts';
import { REASONS } from './words.ts';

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
    partly: (text, facts) => log.push(`partly ${text} ${facts.map((f) => `${f.name}=${f.value}`).join(',')}`),
  };
}

test('the one classifier: a status or an error kind is one term, for every term of the fixed list and one unknown', () => {
  const gqlOld = new Error('Cannot query field "libraryCompliance" on type "Query".');
  const table: [string, unknown, string][] = [
    ['502', 'katalog-manager 502', REASONS.problem],
    ['500', new Error('katalog-manager 500'), REASONS.problem],
    ['429', 'katalog-manager 429', REASONS.busy],
    ['408', 'katalog-manager 408', REASONS.unreachable],
    ['a fetch with no answer (TypeError)', new TypeError('Failed to fetch'), REASONS.unreachable],
    ['a network error as text', 'NetworkError when attempting to fetch resource.', REASONS.unreachable],
    ['400', 'katalog-manager 400', REASONS.rejected],
    ['a query the server does not take', new Error('Cannot query field "x" on type "Y".'), REASONS.rejected],
    ['403', 'katalog-manager 403', REASONS.notAllowed],
    ['404', new Error('katalog-manager 404'), REASONS.notFound],
    ['a schema the server does not know', gqlOld, REASONS.tooOld],
    ['a type it does not know', 'Unknown type "ComplianceKind".', REASONS.tooOld],
    ['unknown: any other words', 'pq: connection refused', REASONS.problem],
    ['unknown: an empty message', '', REASONS.problem],
  ];
  for (const [what, input, term] of table) assert.equal(reasonOf(input).reason, term, what);
  // every term of the list but one is reached from a status or an error kind;
  // "titles changed" is the queue's own answer (refusedBanner)
  const reached = new Set(table.map((r) => r[2]));
  for (const t of Object.values(REASONS)) if (t !== REASONS.changed) assert.ok(reached.has(t), t);
  // the server's words stay for details; a too-old server's say whose they are
  assert.equal(reasonOf(gqlOld).details, `katalog-manager: ${gqlOld.message}`);
  assert.equal(reasonOf('katalog-manager 404').details, 'HTTP 404');
  assert.equal(reasonOf('katalog-manager 403').allowed, false);
  assert.equal(reasonOf(new TypeError('x')).allowed, true);
});

// a send that waits until the test lets it end
function slowSend(counter: { n: number }) {
  let end: () => void = () => {};
  const waiting = new Promise<void>((r) => (end = r));
  return {
    run: async () => {
      counter.n++;
      await waiting;
      return { done: true, text: 'done' };
    },
    end: () => end(),
  };
}

// one key of a set of gates, as a gate of its own
function lane(gates: SendGates, key: string) {
  return {
    through: <T>(run: () => Promise<T>) => gates.through(key, run),
    get busy() {
      return gates.busy(key);
    },
  };
}

test('one dialog, one send at a time: send, cancel, another action, open again, send is one request', async () => {
  const requests = { n: 0 };
  const gates = new SendGates();
  const identify = lane(gates, 'identify');
  const validate = lane(gates, 'validate');
  const page = sink();
  const dialog = sink();
  const slow = slowSend(requests);
  // the first send of the identify dialog
  const first = identify.through(() => submit(dialog, 'couldn’t match the title', slow.run, () => {}, { open: () => false, page }));
  assert.equal(identify.busy, true);
  // the dialog is cancelled, another action runs and ends: its own gate, not the dialog's
  const other = await validate.through(async () => 'validated');
  assert.deepEqual(other, { sent: true, value: 'validated' });
  assert.equal(validate.busy, false);
  assert.equal(identify.busy, true, 'another action ends: the identify dialog is still sending');
  // the dialog is opened again and sends: refused, run never called
  const second = await identify.through(() => submit(dialog, 'couldn’t match the title', slowSend(requests).run, () => {}));
  assert.deepEqual(second, { sent: false });
  assert.equal(requests.n, 1);
  slow.end();
  assert.deepEqual(await first, { sent: true, value: true });
  assert.equal(identify.busy, false);
  // once the answer came, the dialog sends again
  const again = slowSend(requests);
  const third = identify.through(() => submit(dialog, 'couldn’t match the title', again.run, () => {}));
  again.end();
  assert.deepEqual(await third, { sent: true, value: true });
  assert.equal(requests.n, 2);
});

test('save and unlock are one dialog’s sends: one gate, each blocks the other, a failed send frees it', async () => {
  const requests = { n: 0 };
  const edit = lane(new SendGates(), 'edit');
  const save = slowSend(requests);
  const saving = edit.through(save.run);
  assert.deepEqual(await edit.through(slowSend(requests).run), { sent: false }, 'unlock while save sends');
  assert.equal(requests.n, 1);
  save.end();
  await saving;
  // a send that throws frees the gate too
  await assert.rejects(edit.through(async () => { throw new Error('katalog-manager 502'); }));
  assert.equal(edit.busy, false);
  const unlock = slowSend(requests);
  const unlocking = edit.through(unlock.run);
  assert.deepEqual(await edit.through(save.run), { sent: false }, 'save while unlock sends');
  unlock.end();
  await unlocking;
  assert.equal(requests.n, 2);
});

test('a dialog whose view was left reports above the views; a view that is there keeps its own page', async () => {
  const here = sink();
  const above = sink();
  assert.equal(pageFor(true, here, above), here);
  assert.equal(pageFor(false, here, above), above);
  // outside the layout there is nothing above: the view's own page
  assert.equal(pageFor(false, here, null), here);
  // the failure of a send left with its view shows above, not on the page that is gone
  const dialog = sink();
  const away = {
    open: () => false,
    get page() {
      return pageFor(false, here, above);
    },
  };
  assert.equal(await submit(dialog, 'couldn’t retry the failed steps', async () => { throw new Error('katalog-manager 502'); }, () => {}, away), false);
  assert.equal(above.log.some((l) => l.startsWith('fail')), true);
  assert.equal(here.log.some((l) => l.startsWith('fail')), false);
  assert.equal(dialog.log.some((l) => l.startsWith('fail')), false);
});

test('one input, one cause: the error and its message are classified alike in every place that classifies', () => {
  const inputs: [string, Error][] = [
    ['a fetch with no answer', new TypeError('Failed to fetch')],
    ['a TypeError that is no failed fetch', new TypeError("Cannot read properties of null (reading 'status')")],
    ['an Error with a fetch’s words', new Error('Load failed')],
    ['an Error with a status', new Error('katalog-manager 502')],
    ['an Error with other words', new Error('pq: connection refused')],
  ];
  for (const [what, e] of inputs) {
    const byError = reasonOf(e);
    assert.deepEqual(reasonOf(e.message), byError, what);
    assert.equal(couldntLoad('the rules', e.message).reason, byError.reason, what);
    assert.equal(loadFailure(e).reason, byError.reason, what);
    assert.equal(loadFailure(e.message).reason, byError.reason, what);
    assert.equal(causeFacts(e.message)[0].value, byError.reason, what);
    assert.equal(failedAs('couldn’t do it', e).facts?.[0].value, byError.reason, what);
    assert.equal(staleFacts(null, e)[0].value, byError.reason, what);
  }
  // the TypeError that is no fetch is a server's problem, as its message was
  assert.equal(reasonOf(new TypeError('x')).reason, REASONS.problem);
  assert.equal(reasonOf(new TypeError('Failed to fetch')).reason, REASONS.unreachable);
});

test('the rule for "server not reachable": one mark where fetch is called, and each known word of the browsers', async () => {
  // each known message, as an error and as text: unchanged
  for (const m of ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed', 'Network request failed']) {
    assert.equal(reasonOf(new TypeError(m)).reason, REASONS.unreachable, m);
    assert.equal(reasonOf(m).reason, REASONS.unreachable, m);
    assert.equal(reasonOf(m).details, m, m);
  }
  // a TypeError the fetch call rejects with, whatever its message, is no answer
  const rejected = await reaching(Promise.reject(new TypeError('something no browser says yet'))).catch((e) => e);
  assert.equal(reasonOf(rejected).reason, REASONS.unreachable);
  assert.equal(reasonOf(rejected).details, 'something no browser says yet', 'the browser’s words stay under details');
  // the mark survives as text, as the console passes it on
  assert.equal(reasonOf(failureText(rejected)).reason, REASONS.unreachable);
  assert.equal(causeFacts(failureText(rejected))[0].value, REASONS.unreachable);
  assert.equal(failedAs(null, rejected).text, 'something no browser says yet');
  // an error that is not a TypeError passes through as it was
  const other = new Error('katalog-manager 502');
  assert.equal(await reaching(Promise.reject(other)).catch((e) => e), other);
  // a TypeError raised anywhere else (the answer's body, the console's own code) stays a server problem
  assert.equal(reasonOf(new TypeError('Cannot read properties of null')).reason, REASONS.problem);
  assert.equal(reasonOf(new TypeError('something no browser says yet')).reason, REASONS.problem);
  assert.equal(reasonOf('something no browser says yet').reason, REASONS.problem);
  // an answer is passed through
  assert.equal(await reaching(Promise.resolve(7)), 7);
});

test('where a dialog’s failure is shown: in the dialog while it is open, on the page once it has been left', () => {
  const dialog = sink();
  const page = sink();
  assert.equal(sinkFor(true, dialog, page), dialog);
  assert.equal(sinkFor(false, dialog, page), page);
});

test('a send done in part is the page’s warning with its counts, the dialog closed, whether the dialog is open or left', async () => {
  for (const isOpen of [true, false]) {
    const dialog = sink();
    const page = sink();
    let closed = 0;
    const answer = { done: true, text: '', partly: { text: 'retry partly sent', facts: [{ name: 'retried', value: '7' }, { name: 'not sent', value: '2' }] } };
    assert.equal(await submit(dialog, 'couldn’t retry the failed steps', async () => answer, () => closed++, { open: () => isOpen, page }), true);
    assert.equal(closed, 1);
    assert.deepEqual(page.log, ['partly retry partly sent retried=7,not sent=2']);
    assert.deepEqual(dialog.log, ['clear', 'clear']);
  }
});

test('a done answer with no words is no toast', async () => {
  const s = sink();
  assert.equal(await attempt(s, 'couldn’t queue the title', async () => ({ done: true, text: '' })), true);
  assert.deepEqual(s.log, ['clear']);
});

test('a send done after the dialog was left is a toast, and the page’s older banner is cleared', async () => {
  const dialog = sink();
  const page = sink();
  await submit(dialog, 'couldn’t save', async () => ({ done: true, text: 'saved' }), () => {}, { open: () => false, page });
  assert.deepEqual(dialog.log, ['clear', 'show true saved -']);
  assert.deepEqual(page.log, ['clear']);
});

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
