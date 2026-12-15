import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DialogSend, Gate, aboveFollows, type Sink } from './outcome.ts';
import type { DeleteResult } from './deletion.ts';

// DialogSend is what useDialog holds: these tests drive it as the hook does.

function sink(): Sink & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    clear: () => log.push('clear'),
    show: (done, text, details) => log.push(`show ${done} ${text} ${details ?? '-'}`),
    fail: (e, asked) => log.push(`fail ${e instanceof Error ? e.message : String(e)} ${asked ?? '-'}`),
    partly: (text) => log.push(`partly ${text}`),
  };
}
const fails = (log: string[]) => log.filter((l) => l.startsWith('fail'));

// a send that waits until the test lets it end, and counts the requests it makes
function pending(counter: { n: number }, outcome: 'done' | 'throws' = 'done') {
  let end: () => void = () => {};
  const waiting = new Promise<void>((r) => (end = r));
  return {
    run: async () => {
      counter.n++;
      await waiting;
      if (outcome === 'throws') throw new Error('katalog-manager 502');
      return { done: true, text: 'done' };
    },
    end: () => end(),
  };
}

test('a dialog sends once: send, cancel, another action, open again, send is one request, and one gate lives for the view', async () => {
  const requests = { n: 0 };
  const box = new DialogSend(true);
  const [dialog, page] = [sink(), sink()];
  const first = pending(requests);
  const sending = box.send(dialog, page, null, 'couldn’t match the title', first.run, () => {});
  assert.equal(box.busy, true);
  // cancelled, another action runs and ends on its own gate
  box.setOpen(false);
  assert.deepEqual(await new Gate().through(async () => 'validated'), { sent: true, value: 'validated' });
  assert.equal(box.busy, true);
  // opened again and sent: refused, its run is never called
  box.setOpen(true);
  assert.equal(await box.send(dialog, page, null, 'couldn’t match the title', pending(requests).run, () => {}), false);
  assert.equal(requests.n, 1);
  first.end();
  assert.equal(await sending, true);
  assert.equal(box.busy, false);
  // after the answer it sends again, and a send that throws frees it too
  const again = pending(requests, 'throws');
  const second = box.send(dialog, page, null, 'couldn’t match the title', again.run, () => {});
  again.end();
  assert.equal(await second, false);
  assert.equal(box.busy, false);
  assert.equal(requests.n, 2);
  const third = pending(requests);
  const thirdSend = box.send(dialog, page, null, 'couldn’t match the title', third.run, () => {});
  third.end();
  assert.equal(await thirdSend, true);
  assert.equal(requests.n, 3);
});

test('its busy flag is told to whoever listens: true when the send starts, false when it ends, and not for a refused send', async () => {
  const box = new DialogSend();
  const seen: boolean[] = [];
  const stop = box.subscribe(() => seen.push(box.busy));
  const slow = pending({ n: 0 });
  const sending = box.send(sink(), sink(), null, 'x', slow.run, () => {});
  assert.deepEqual(seen, [true]);
  await box.send(sink(), sink(), null, 'x', pending({ n: 0 }).run, () => {});
  assert.deepEqual(seen, [true], 'a refused send changes nothing');
  slow.end();
  await sending;
  assert.deepEqual(seen, [true, false]);
  stop();
  const quick = pending({ n: 0 });
  const after = box.send(sink(), sink(), null, 'x', quick.run, () => {});
  quick.end();
  await after;
  assert.deepEqual(seen, [true, false], 'a listener that stopped hears nothing');
});

test('a failure goes where the admin is: the dialog while it is open, the page once it was left, above the views once the view was left too', async () => {
  const boom = async () => {
    throw new Error('katalog-manager 502');
  };
  // open: its own banner
  {
    const [dialog, page, above] = [sink(), sink(), sink()];
    const box = new DialogSend(false);
    box.setOpen(true);
    assert.equal(await box.send(dialog, page, above, 'couldn’t retry', boom, () => {}), false);
    assert.equal(fails(dialog.log).length, 1);
    assert.deepEqual([fails(page.log).length, fails(above.log).length], [0, 0]);
  }
  // the dialog left, the view still there: the page
  {
    const [dialog, page, above] = [sink(), sink(), sink()];
    const box = new DialogSend(true);
    box.setOpen(false);
    await box.send(dialog, page, above, 'couldn’t retry', boom, () => {});
    assert.deepEqual([fails(dialog.log).length, fails(page.log).length, fails(above.log).length], [0, 1, 0]);
  }
  // the view left while the send ran (read when the answer comes): above the views
  {
    const [dialog, page, above] = [sink(), sink(), sink()];
    const box = new DialogSend(true);
    let fail: () => void = () => {};
    const sending = box.send(dialog, page, above, 'couldn’t retry', () => new Promise((_, no) => (fail = () => no(new Error('katalog-manager 502')))), () => {});
    box.leave();
    fail();
    await sending;
    assert.deepEqual([fails(dialog.log).length, fails(page.log).length, fails(above.log).length], [0, 0, 1]);
  }
  // no layout above: the view's page
  {
    const [dialog, page] = [sink(), sink()];
    const box = new DialogSend(true);
    box.leave();
    await box.send(dialog, page, null, 'couldn’t retry', boom, () => {});
    assert.deepEqual([fails(dialog.log).length, fails(page.log).length], [0, 1]);
  }
  // a view entered again has its dialog back
  {
    const [dialog, page, above] = [sink(), sink(), sink()];
    const box = new DialogSend(true);
    box.leave();
    box.enter();
    await box.send(dialog, page, above, 'couldn’t retry', boom, () => {});
    assert.deepEqual([fails(dialog.log).length, fails(page.log).length, fails(above.log).length], [1, 0, 0]);
  }
});

test('a done send closes the dialog and its answer is a toast, wherever the dialog is', async () => {
  const [dialog, page, above] = [sink(), sink(), sink()];
  const box = new DialogSend(true);
  let closed = 0;
  assert.equal(await box.send(dialog, page, above, 'couldn’t save', async () => ({ done: true, text: 'saved' }), () => closed++), true);
  assert.equal(closed, 1);
  assert.deepEqual(dialog.log, ['clear', 'show true saved -']);
  // a send that is not done leaves the dialog open
  assert.equal(await box.send(dialog, page, above, 'couldn’t save', async () => ({ done: false, text: '' }), () => closed++), false);
  assert.equal(closed, 1);
});

test('a failure shown above the views goes when a dialog is opened, and not for a failure, a refused send or a send that was done', async () => {
  const box = new DialogSend(false);
  const [dialog, page, above] = [sink(), sink(), sink()];
  const boom = async () => {
    throw new Error('katalog-manager 502');
  };
  await box.send(dialog, page, above, 'couldn’t retry', boom, () => {});
  assert.equal(above.log.includes('clear'), false, 'a failure leaves what is above alone');
  const slow = pending({ n: 0 });
  const sending = box.send(dialog, page, above, 'couldn’t retry', slow.run, () => {});
  await box.send(dialog, page, above, 'couldn’t retry', async () => ({ done: true, text: 'x' }), () => {});
  assert.equal(above.log.includes('clear'), false, 'a refused send leaves it alone');
  slow.end();
  assert.equal(await sending, true);
  assert.deepEqual(above.log, [], 'a send that was done leaves it alone');
  // clearing the dialog (every open handler does) takes it away; with nothing above, only the dialog's own
  box.clear(dialog, above);
  assert.deepEqual(above.log, ['clear']);
  assert.doesNotThrow(() => box.clear(dialog, null));
});

test('a failure shown above the views while a dialog is open is still shown after that dialog’s send succeeded', async () => {
  const box = new DialogSend(false);
  const [dialog, page, above] = [sink(), sink(), sink()];
  box.clear(dialog, above); // the dialog is opened: the banner is clear
  above.log.length = 0;
  above.fail(new Error('katalog-manager 502'), 'couldn’t retry'); // another action's failure arrives
  let closed = 0;
  assert.equal(await box.send(dialog, page, above, 'couldn’t save', async () => ({ done: true, text: 'saved' }), () => closed++), true);
  assert.equal(closed, 1);
  assert.deepEqual(above.log, ['fail katalog-manager 502 couldn’t retry'], 'nothing took the failure away');
});

test('the banner above the views shows on the path it first appeared on and goes at the next change of path', () => {
  assert.deepEqual(aboveFollows(null, '/a', false), { at: null, clear: false });
  assert.deepEqual(aboveFollows(null, '/b', true), { at: '/b', clear: false }, 'it appears: stays where it showed');
  assert.deepEqual(aboveFollows('/b', '/b', true), { at: '/b', clear: false }, 'rendered again on the same path');
  assert.deepEqual(aboveFollows('/b', '/c', true), { at: null, clear: true }, 'the admin moved on');
  assert.deepEqual(aboveFollows('/b', '/b', false), { at: null, clear: false }, 'dismissed: nothing to follow');
});

const result: DeleteResult = { deleted: true, itemsRemoved: 2, filesRemoved: 1, packagesRemoved: 0, errors: ['one'] };

test('a delete that was done closes the dialog and goes to the list with what was deleted; one that failed does neither', async () => {
  const box = new DialogSend(true);
  const calls: string[] = [];
  const after = {
    close: () => calls.push('close'),
    toList: (state: { deleted: { title: string; summary: string; errors: string[] } }) => calls.push(`list ${state.deleted.title} | ${state.deleted.summary} | ${state.deleted.errors.join(',')}`),
  };
  assert.equal(await box.sendDelete(sink(), sink(), null, 'couldn’t delete the title', 'Sample title', { files: true, packages: false }, async () => result, after), true);
  assert.deepEqual(calls, ['close', 'list Sample title | removed 2 items from the catalog, 1 media file from disk | one']);
  calls.length = 0;
  const failed = await box.sendDelete(sink(), sink(), null, 'couldn’t delete the title', 'Sample title', { files: false, packages: false }, async () => { throw new Error('katalog-manager 502'); }, after);
  assert.equal(failed, false);
  assert.deepEqual(calls, []);
  // and the gate holds for a delete as for any send
  const slow = pending({ n: 0 });
  const one = box.send(sink(), sink(), null, 'x', slow.run, () => {});
  assert.equal(await box.sendDelete(sink(), sink(), null, 'x', 'Sample title', { files: false, packages: false }, async () => result, after), false);
  assert.deepEqual(calls, []);
  slow.end();
  await one;
});
