import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DialogSend, SEND_LIMIT_MS, SendGates, Signal, failedAs, reasonOf, type Fact, type Sink } from './outcome.ts';
import type { DeleteResult } from './deletion.ts';

// What the dialogs' sends leave behind once they end: the banner of an
// earlier send, the list, the title of a failure, a send that never answers,
// a view entered again, the registry.

// a sink that holds a banner as the views do: a failure sets it, a clear or a
// toast takes it away
function banner(): Sink & { shown: string | null; also: readonly Fact[] | undefined } {
  const s = {
    shown: null as string | null,
    also: undefined as readonly Fact[] | undefined,
    clear: () => {
      s.shown = null;
    },
    show: (done: boolean, text: string) => {
      s.shown = done ? null : text;
    },
    fail: (e: unknown, asked?: string | null, also?: readonly Fact[]) => {
      s.shown = `${asked ?? ''} ${e instanceof Error ? e.message : String(e)}`.trim();
      s.also = also;
    },
    partly: (text: string) => {
      s.shown = text;
    },
  };
  return s;
}

const boom = async () => {
  throw new Error('katalog-manager 502');
};
const result: DeleteResult = { deleted: true, itemsRemoved: 1, filesRemoved: 0, packagesRemoved: 0, errors: [] };
const noFiles = { files: false, packages: false };

test('a failure banner of an earlier send goes when the next send of that dialog is done, with a text or without', async () => {
  const box = new DialogSend(false, 'delete m1', new SendGates());
  const [dialog, page] = [banner(), banner()];
  await box.send(dialog, page, null, 'couldn’t delete the title', boom, () => {});
  assert.match(page.shown ?? '', /502/, 'the failure is the page’s while the dialog is closed');
  // a send done with a toast
  await box.send(dialog, page, null, 'x', async () => ({ done: true, text: 'saved' }), () => {});
  assert.equal(page.shown, null);
  // and one done with no text to show
  await box.send(dialog, page, null, 'x', boom, () => {});
  assert.notEqual(page.shown, null);
  await box.send(dialog, page, null, 'x', async () => ({ done: true, text: '' }), () => {});
  assert.equal(page.shown, null, 'nothing is left of the earlier failure');
});

test('a send done in part keeps the page’s warning, and a failed send keeps the page’s banner', async () => {
  const box = new DialogSend(false, 'reencode m1', new SendGates());
  const [dialog, page] = [banner(), banner()];
  const partly = { done: true, text: '', partly: { text: 'partly', facts: [] } };
  await box.send(dialog, page, null, 'x', async () => partly, () => {});
  assert.equal(page.shown, 'partly');
  await box.send(dialog, page, null, 'x', boom, () => {});
  assert.match(page.shown ?? '', /502/);
});

test('a delete that ended away from its page tells the list to read again; one that went to the list, or failed, does not', async () => {
  const box = new DialogSend(true, 'delete m1', new SendGates());
  const calls: string[] = [];
  const after = (here: boolean) => ({
    close: () => {},
    toList: () => calls.push('toList'),
    stillHere: () => here,
    listChanged: () => calls.push('listChanged'),
  });
  await box.sendDelete(banner(), banner(), null, 'x', 'Sample title', noFiles, async () => result, after(false));
  assert.deepEqual(calls, ['listChanged']);
  calls.length = 0;
  await box.sendDelete(banner(), banner(), null, 'x', 'Sample title', noFiles, async () => result, after(true));
  assert.deepEqual(calls, ['toList']);
  calls.length = 0;
  await box.sendDelete(banner(), banner(), null, 'x', 'Sample title', noFiles, boom, after(false));
  assert.deepEqual(calls, []);
});

test('a signal reaches those who listen, and not those who stopped', () => {
  const signal = new Signal();
  let reads = 0;
  const stop = signal.subscribe(() => reads++);
  signal.fire();
  stop();
  signal.fire();
  assert.equal(reads, 1);
});

test('a failed delete shown on another page carries the title as data, after the cause; in its own dialog it does not', async () => {
  const left = new DialogSend(true, 'delete m1', new SendGates());
  left.leave();
  const [dialog, page] = [banner(), banner()];
  await left.sendDelete(dialog, page, null, 'couldn’t delete the title', 'sample TITLE', noFiles, boom, {
    close: () => {},
    toList: () => {},
    stillHere: () => false,
  });
  assert.deepEqual(page.also, [{ name: 'title', value: 'sample TITLE' }]);
  const open = new DialogSend(true, 'delete m2', new SendGates());
  const [dialog2, page2] = [banner(), banner()];
  await open.sendDelete(dialog2, page2, null, 'couldn’t delete the title', 'sample TITLE', noFiles, boom, {
    close: () => {},
    toList: () => {},
    stillHere: () => false,
  });
  assert.equal(dialog2.also, undefined);
  assert.equal(page2.shown, null);
  // the facts: the cause first, the server’s words, then the title
  assert.deepEqual(failedAs('couldn’t delete the title', new Error('katalog-manager 502'), [{ name: 'title', value: 'sample TITLE' }]).facts, [
    { name: 'cause', value: 'server problem' },
    { name: 'details', value: 'HTTP 502' },
    { name: 'title', value: 'sample TITLE' },
  ]);
});

test('a send that never answers frees its action after the limit, reads as server not reachable, and shows no second outcome for a late answer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gates = new SendGates();
  const box = new DialogSend(true, 'identify m1', gates);
  const dialog = banner();
  let answer: () => void = () => {};
  const never = () => new Promise<{ done: boolean; text: string }>((r) => (answer = () => r({ done: true, text: 'late' })));
  let closed = 0;
  const sending = box.send(dialog, banner(), null, 'couldn’t match the title', never, () => closed++);
  assert.equal(box.busy, true);
  t.mock.timers.tick(SEND_LIMIT_MS - 1);
  assert.equal(box.busy, true, 'not before the limit');
  t.mock.timers.tick(1);
  await new Promise((r) => setImmediate(r));
  assert.equal(box.busy, false, 'the action is free again');
  assert.equal(await sending, false);
  assert.equal(dialog.shown, 'couldn’t match the title no answer:');
  assert.equal(reasonOf(new Error('no answer: ')).reason, 'server not reachable');
  const shown = dialog.shown;
  answer();
  await Promise.resolve();
  assert.equal(dialog.shown, shown, 'a late answer shows nothing');
  assert.equal(closed, 0);
  assert.equal(SEND_LIMIT_MS, 30_000);
});

test('a send that answers in time stops its timer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const box = new DialogSend(true, 'identify m1', new SendGates());
  assert.equal(await box.send(banner(), banner(), null, 'x', async () => ({ done: true, text: 'saved' }), () => {}), true);
  t.mock.timers.tick(SEND_LIMIT_MS * 2);
  assert.equal(box.busy, false);
});

test('a send that ends in a view entered again reads its page again, with the dialog there open or not', async () => {
  const gates = new SendGates();
  const first = new DialogSend(true, 'edit m1', gates);
  const second = new DialogSend(false, 'edit m1', gates);
  const landed: string[] = [];
  second.receives(banner(), () => landed.push('read again'));
  first.leave();
  let end: () => void = () => {};
  const waiting = new Promise<void>((r) => (end = r));
  const sending = first.send(banner(), banner(), banner(), 'x', async () => {
    await waiting;
    return { done: true, text: 'saved' };
  }, () => {});
  end();
  assert.equal(await sending, true);
  assert.deepEqual(landed, ['read again']);
  // a failed send reads nothing again
  landed.length = 0;
  await first.send(banner(), banner(), banner(), 'x', boom, () => {});
  assert.deepEqual(landed, []);
});

test('the registry of the dialogs is empty once their views were left, and joined again on entering', () => {
  const gates = new SendGates();
  const boxes = [new DialogSend(false, 'a', gates), new DialogSend(false, 'b', gates), new DialogSend(true, 'c', gates)];
  assert.equal(gates.joined, 3);
  boxes.forEach((b) => b.leave());
  assert.equal(gates.joined, 0);
  boxes[0].enter();
  assert.equal(gates.joined, 1);
  boxes[0].leave();
  assert.equal(gates.joined, 0);
  assert.equal(gates.busy('a'), false);
});
