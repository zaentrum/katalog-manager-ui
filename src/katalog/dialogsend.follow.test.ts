import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DialogSend, SendGates, afterDelete, type Sink } from './outcome.ts';
import type { DeleteResult } from './deletion.ts';

// A view left and entered again while its send runs: the dialog open in the
// second visit does what the first visit's would have, when the send ends.

function sink(): Sink & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    clear: () => log.push('clear'),
    show: (done, text, details) => log.push(`show ${done} ${text} ${details ?? '-'}`),
    fail: (e, asked) => log.push(`fail ${e instanceof Error ? e.message : String(e)} ${asked ?? '-'}`),
    partly: (text, facts, state) => log.push(`partly ${state ?? 'warning'} ${text} ${facts.map((f) => `${f.name}=${f.value}`).join(',')}`),
  };
}

function pending(counter: { n: number }, outcome: 'done' | 'throws' = 'done') {
  let end: () => void = () => {};
  const waiting = new Promise<void>((r) => (end = r));
  return {
    run: async () => {
      counter.n++;
      await waiting;
      if (outcome === 'throws') throw new Error('katalog-manager 502');
      return { done: true, text: 'matched' };
    },
    end: () => end(),
  };
}

// the first visit's dialog sends, its view is left, the view is entered again
// and its dialog opened (nothing to send: its button is disabled while busy)
function visits() {
  const gates = new SendGates();
  const first = new DialogSend(true, 'identify m1', gates);
  const second = new DialogSend(false, 'identify m1', gates);
  const dialog2 = sink();
  const landed: string[] = [];
  second.receives(dialog2, () => landed.push('landed'));
  first.enter();
  second.enter();
  first.leave();
  second.setOpen(true);
  return { first, second, dialog2, landed };
}

test('a send done after its view was entered again closes the dialog open there, and shows its toast', async () => {
  const { first, second, dialog2, landed } = visits();
  const [dialog1, page, above] = [sink(), sink(), sink()];
  const requests = { n: 0 };
  const slow = pending(requests);
  let closedFirst = 0;
  const sending = first.send(dialog1, page, above, 'couldn’t match the title', slow.run, () => closedFirst++);
  assert.equal(second.busy, true);
  slow.end();
  assert.equal(await sending, true);
  assert.equal(requests.n, 1);
  assert.equal(closedFirst, 1);
  assert.deepEqual(landed, ['landed'], 'the second visit’s dialog closes and reads again');
  assert.deepEqual(dialog1.log, ['clear', 'show true matched -'], 'the toast');
  assert.deepEqual(dialog2.log, [], 'nothing of a failure in the second dialog');
  assert.equal(second.busy, false);
});

test('a send that fails after its view was entered again shows the failure in the dialog open there, and leaves it as typed', async () => {
  const { first, second, dialog2, landed } = visits();
  const [dialog1, page, above] = [sink(), sink(), sink()];
  const slow = pending({ n: 0 }, 'throws');
  const sending = first.send(dialog1, page, above, 'couldn’t match the title', slow.run, () => {});
  slow.end();
  assert.equal(await sending, false);
  assert.deepEqual(dialog2.log, ['fail katalog-manager 502 couldn’t match the title']);
  assert.deepEqual([page.log, above.log, landed], [[], [], []], 'not above the views, and the dialog stays open');
  assert.equal(second.busy, false, 'its button is enabled again');
});

test('with no dialog open in the view entered again, nothing lands and a failure goes where it went before', async () => {
  const { first, second, dialog2, landed } = visits();
  second.setOpen(false);
  const [dialog1, page, above] = [sink(), sink(), sink()];
  const slow = pending({ n: 0 }, 'throws');
  const sending = first.send(dialog1, page, above, 'couldn’t match the title', slow.run, () => {});
  slow.end();
  await sending;
  assert.deepEqual([dialog2.log, landed], [[], []]);
  assert.equal(above.log.length, 1);
  // another key is no follower
  const gates = new SendGates();
  const a = new DialogSend(true, 'identify m1', gates);
  const b = new DialogSend(true, 'identify m2', gates);
  const seen: string[] = [];
  b.receives(sink(), () => seen.push('landed'));
  a.enter();
  b.enter();
  a.leave();
  const fast = pending({ n: 0 });
  const done = a.send(sink(), sink(), null, 'x', fast.run, () => {});
  fast.end();
  await done;
  assert.deepEqual(seen, []);
});

test('a delete that ended on the page it was sent from goes to the list; one that ended elsewhere does not', () => {
  let path = '/katalog/item/m1';
  const calls: string[] = [];
  const after = afterDelete('/katalog/item/m1', () => path, { close: () => calls.push('close'), toList: () => calls.push('list') });
  assert.equal(after.stillHere(), true);
  path = '/katalog/item/m2';
  assert.equal(after.stillHere(), false, 'read when the answer comes, not when the delete was sent');
  path = '/katalog/scans';
  assert.equal(after.stillHere(), false);
  path = '/katalog/item/m1';
  assert.equal(after.stillHere(), true);
});

test('a delete that ended elsewhere says what the list says: the status term, the title as data, the counts as facts', async () => {
  const box = new DialogSend(true, 'delete m1', new SendGates());
  box.leave();
  const r: DeleteResult = { deleted: true, itemsRemoved: 3, filesRemoved: 2, packagesRemoved: 1, errors: [] };
  const [dialog, page, above] = [sink(), sink(), sink()];
  await box.sendDelete(dialog, page, above, 'x', 'Sample title', { files: true, packages: true }, async () => r, {
    close: () => {},
    stillHere: () => false,
    toList: () => {},
  });
  assert.deepEqual(above.log, ['clear', 'partly success deleted title=Sample title,items removed=3,media files removed=2,packages removed=1']);
  const [dialog2, page2, above2] = [sink(), sink(), sink()];
  await box.sendDelete(dialog2, page2, above2, 'x', 'Sample title', { files: true, packages: false }, async () => ({ ...r, errors: ['a: busy'] }), {
    close: () => {},
    stillHere: () => false,
    toList: () => {},
  });
  assert.deepEqual(above2.log, ['clear', 'partly warning deleted title=Sample title,items removed=3,media files removed=2,error=a: busy']);
});
