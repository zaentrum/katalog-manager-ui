import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DialogSend, SendGates, aboveFollows, goesToList, type Sink } from './outcome.ts';
import type { DeleteResult } from './deletion.ts';

// DialogSend is what useDialog holds: these tests drive it as the hook does.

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
  assert.deepEqual(await new SendGates().through('validate', async () => 'validated'), { sent: true, value: 'validated' });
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
    stillHere: () => true,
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

test('the gate is kept by what is sent: a second DialogSend of the same key is refused while the first sends, another key is not, and the key frees itself', async () => {
  const gates = new SendGates();
  const requests = { n: 0 };
  const [first, second, other] = [new DialogSend(true, 'identify m1', gates), new DialogSend(true, 'identify m1', gates), new DialogSend(true, 'identify m2', gates)];
  const slow = pending(requests);
  const sending = first.send(sink(), sink(), null, 'x', slow.run, () => {});
  assert.equal(second.busy, true, 'the view entered again sees the send');
  assert.equal(other.busy, false);
  assert.equal(await second.send(sink(), sink(), null, 'x', pending(requests).run, () => {}), false);
  const otherSlow = pending(requests);
  const otherSending = other.send(sink(), sink(), null, 'x', otherSlow.run, () => {});
  assert.equal(requests.n, 2);
  slow.end();
  otherSlow.end();
  await sending;
  await otherSending;
  assert.equal(second.busy, false);
  const again = pending(requests);
  const next = second.send(sink(), sink(), null, 'x', again.run, () => {});
  again.end();
  assert.equal(await next, true);
  assert.equal(requests.n, 3);
});

test('a delete takes the admin to the list only where the admin is still on that title’s page; elsewhere its outcome shows where the admin is', async () => {
  assert.equal(goesToList('/katalog/item/m1', '/katalog/item/m1'), true);
  assert.equal(goesToList('/katalog/item/m1', '/katalog/scans'), false);
  assert.equal(goesToList('/katalog/item/m1', '/katalog/item/m2'), false);
  const box = new DialogSend(true, 'delete m1', new SendGates());
  const calls: string[] = [];
  const mk = (here: boolean) => ({
    close: () => calls.push('close'),
    stillHere: () => here,
    toList: () => calls.push('list'),
  });
  const [dialog, page, above] = [sink(), sink(), sink()];
  // left the title's page and the view with it: it shows above the views, nothing navigates
  box.leave();
  assert.equal(await box.sendDelete(dialog, page, above, 'x', 'Sample title', { files: false, packages: false }, async () => ({ ...result, errors: [] }), mk(false)), true);
  assert.deepEqual(calls, ['close']);
  assert.deepEqual(above.log, [
    'clear',
    'partly success deleted title=Sample title,items removed=2,files=left on disk',
  ]);
  assert.deepEqual(page.log, []);
  // the view is still there (a dialog left only): the page shows it; errors make it a warning
  calls.length = 0;
  box.enter();
  const [dialog2, page2, above2] = [sink(), sink(), sink()];
  await box.sendDelete(dialog2, page2, above2, 'x', 'Sample title', { files: false, packages: false }, async () => result, mk(false));
  assert.deepEqual(calls, ['close']);
  assert.deepEqual(page2.log, ['clear', 'partly warning deleted title=Sample title,items removed=2,files=left on disk,error=one']);
  assert.deepEqual(above2.log, []);
  // still on the page: it navigates and shows nothing of its own
  calls.length = 0;
  const [dialog3, page3, above3] = [sink(), sink(), sink()];
  await box.sendDelete(dialog3, page3, above3, 'x', 'Sample title', { files: false, packages: false }, async () => result, mk(true));
  assert.deepEqual(calls, ['close', 'list']);
  assert.deepEqual(page3.log, ['clear'], 'it only takes away an older banner');
});
