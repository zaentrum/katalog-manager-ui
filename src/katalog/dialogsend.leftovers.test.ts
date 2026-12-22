import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DialogSend, SEND_LIMIT_MS, SendGates, Signal, failedAs, limited, reasonOf, type Fact, type Sink } from './outcome.ts';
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
  // the dialog closed while it sent, the admin still on that title's page: its
  // heading names the title already, so the failure adds no title fact
  const closed = new DialogSend(false, 'delete m3', new SendGates());
  const [dialog3, page3] = [banner(), banner()];
  await closed.sendDelete(dialog3, page3, null, 'couldn’t delete the title', 'sample TITLE', noFiles, boom, {
    close: () => {},
    toList: () => {},
    stillHere: () => true,
  });
  assert.match(page3.shown ?? '', /502/, 'the failure is on the page');
  assert.equal(page3.also, undefined, 'no title fact on the title’s own page');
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

// the fake clock's timers that are pending, and how many fired: the clock
// holds no count of its own, so the calls to it are counted
function watchTimers(t: import('node:test').TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const fake = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  const pending = new Set<unknown>();
  const seen = { fired: 0 };
  globalThis.setTimeout = ((fn: () => void, ms?: number) => {
    const h = fake.set(() => {
      pending.delete(h);
      seen.fired++;
      fn();
    }, ms);
    pending.add(h);
    return h;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((h: Parameters<typeof clearTimeout>[0]) => {
    pending.delete(h);
    fake.clear(h);
  }) as typeof clearTimeout;
  t.after(() => {
    globalThis.setTimeout = fake.set;
    globalThis.clearTimeout = fake.clear;
  });
  return { pending, seen };
}

test('a throw while a late answer is taken is reported, and breaks nothing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reported: unknown[] = [];
  t.mock.method(console, 'error', (e: unknown) => reported.push(e));
  let answer: (v: number) => void = () => {};
  const broke = new Error('the page was gone');
  const sent = limited(() => new Promise<number>((r) => (answer = r)), 10, () => {
    throw broke;
  });
  t.mock.timers.tick(10);
  await assert.rejects(sent);
  // unhandled, the throw would fail this test
  answer(1);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(reported, [broke]);
});

test('a send that answers in time stops its timer, and so does one that fails in time', async (t) => {
  const timers = watchTimers(t);
  const box = new DialogSend(true, 'identify m1', new SendGates());
  const sending = box.send(banner(), banner(), null, 'x', async () => ({ done: true, text: 'saved' }), () => {});
  assert.equal(timers.pending.size, 1, 'the limit is running while it sends');
  assert.equal(await sending, true);
  assert.equal(timers.pending.size, 0, 'none left after the answer');
  assert.equal(await box.send(banner(), banner(), null, 'x', boom, () => {}), false);
  assert.equal(timers.pending.size, 0, 'none left after the failure');
  t.mock.timers.tick(SEND_LIMIT_MS * 2);
  assert.equal(timers.seen.fired, 0, 'nothing fires past the limit');
  assert.equal(box.busy, false);
});

// a send that is held and answered when the test says, past the limit
async function pastTheLimit(t: import('node:test').TestContext, key: string) {
  const timers = watchTimers(t);
  const gates = new SendGates();
  const box = new DialogSend(true, key, gates);
  const dialog = banner();
  let answer: (v: { done: boolean; text: string }) => void = () => {};
  let fail: (e: Error) => void = () => {};
  const held = () => new Promise<{ done: boolean; text: string }>((res, rej) => ((answer = res), (fail = rej)));
  const reads: string[] = [];
  box.enter();
  box.receives(dialog, () => reads.push('read'));
  let closed = 0;
  const sending = box.send(dialog, banner(), null, 'couldn’t save the title', held, () => closed++);
  t.mock.timers.tick(SEND_LIMIT_MS);
  assert.equal(await sending, false);
  assert.equal(box.busy, false, 'the action is free again');
  const shown = dialog.shown;
  assert.match(shown ?? '', /no answer/);
  return { box, dialog, answer: (v = { done: true, text: 'late' }) => answer(v), fail, reads, shown, closed: () => closed, timers };
}

test('a late success after the limit reads the page again once, and shows no outcome', async (t) => {
  const s = await pastTheLimit(t, 'edit m1');
  s.answer();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(s.reads, ['read'], 'the data is read again, once');
  assert.equal(s.dialog.shown, s.shown, 'no second outcome, no banner of its own');
  assert.equal(s.closed(), 0);
  assert.equal(s.timers.pending.size, 0);
});

test('a late failure after the limit is dropped: no read, no outcome', async (t) => {
  const s = await pastTheLimit(t, 'edit m2');
  s.fail(new Error('katalog-manager 502'));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(s.reads, []);
  assert.equal(s.dialog.shown, s.shown);
});

test('a late answer that is not done is dropped as a failure is', async (t) => {
  const n = await pastTheLimit(t, 'edit m3');
  n.answer({ done: false, text: '' });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(n.reads, []);
  assert.equal(n.dialog.shown, n.shown);
});

test('a delete done after the limit tells the list and takes the admin still on the page there; one that fails late, with no refusal, does nothing', async (t) => {
  watchTimers(t);
  const box = new DialogSend(true, 'delete m1', new SendGates());
  box.enter();
  const calls: string[] = [];
  const after = {
    close: () => calls.push('close'),
    toList: () => calls.push('toList'),
    stillHere: () => true,
    listChanged: () => calls.push('listChanged'),
  };
  let answer: (r: DeleteResult) => void = () => {};
  let fail: (e: Error) => void = () => {};
  const held = () => new Promise<DeleteResult>((res, rej) => ((answer = res), (fail = rej)));
  const [dialog, page] = [banner(), banner()];
  const sending = box.sendDelete(dialog, page, null, 'couldn’t delete the title', 'sample TITLE', noFiles, held, after);
  t.mock.timers.tick(SEND_LIMIT_MS);
  assert.equal(await sending, false);
  answer(result);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(calls, ['listChanged', 'close', 'toList']);
  const later = new DialogSend(true, 'delete m2', new SendGates());
  const calls2: string[] = [];
  const sending2 = later.sendDelete(banner(), banner(), null, 'x', 'sample TITLE', noFiles, held, { ...after, listChanged: () => calls2.push('listChanged') });
  t.mock.timers.tick(SEND_LIMIT_MS);
  assert.equal(await sending2, false);
  fail(new Error('katalog-manager 502'));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(calls2, []);
});

test('a send that ends in a view entered again reads its page again, with the dialog there open or not', async () => {
  const gates = new SendGates();
  const first = new DialogSend(true, 'edit m1', gates);
  const second = new DialogSend(false, 'edit m1', gates);
  const landed: string[] = [];
  second.receives(banner(), () => landed.push('read again'));
  first.enter();
  second.enter();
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
  assert.equal(gates.joined, 0, 'made, not entered: none joined');
  boxes.forEach((b) => b.enter());
  assert.equal(gates.joined, 3);
  boxes.forEach((b) => b.leave());
  assert.equal(gates.joined, 0);
  boxes[0].enter();
  assert.equal(gates.joined, 1);
  boxes[0].leave();
  assert.equal(gates.joined, 0);
  assert.equal(gates.busy('a'), false);
});

test('a dialog that was made and never entered is not handed out as the view’s peer', async () => {
  const gates = new SendGates();
  const sender = new DialogSend(true, 'edit m1', gates);
  const thrownAway = new DialogSend(true, 'edit m1', gates);
  const real = new DialogSend(true, 'edit m1', gates);
  const landed: string[] = [];
  thrownAway.receives(banner(), () => landed.push('thrown away'));
  real.receives(banner(), () => landed.push('real'));
  sender.enter();
  real.enter();
  assert.equal(gates.joined, 2);
  assert.equal(gates.visitor('edit m1', sender), real.receiver());
  assert.equal(gates.follower('edit m1', sender), real.receiver());
  sender.leave();
  assert.equal(await sender.send(banner(), banner(), banner(), 'x', async () => ({ done: true, text: 'saved' }), () => {}), true);
  assert.deepEqual(landed, ['real']);
  real.leave();
  assert.equal(gates.joined, 0);
});
