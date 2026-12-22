import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Console } from '../../test/dom.ts';

// K.C1: the views' parts as they are drawn, against the harness's stand-in:
// what holds nothing yet is the design system's empty state.

let server: Awaited<ReturnType<typeof standIn>>;
let empty: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  [server, empty] = await Promise.all([standIn(), standIn('empty')]);
});
after(() => {
  server.stop();
  empty.stop();
});

/** The titles of the empty states on the page. */
const emptyStates = (c: Console) => c.all('.nc-illu__title').map((h) => c.text(h));

test('K.C1: activity with nothing in it is the design system’s empty state, one term and no instruction', async () => {
  const c = await openConsole('/katalog-manage/activity', empty.answer);
  await c.until(() => emptyStates(c).length > 0, 'the empty state');
  assert.deepEqual(emptyStates(c), ['no activity yet']);
  assert.equal(c.find('.nc-illu__description'), null);
  await c.close();
});

test('K.C1: processing with no step and no failed step says each as an empty state', async () => {
  const c = await openConsole('/katalog-manage/processing', empty.answer);
  await c.until(() => emptyStates(c).length === 2, 'the two empty states');
  assert.deepEqual(emptyStates(c), ['no steps', 'no failed steps']);
  await c.close();
});

test('K.C1: a title’s tabs with nothing on them are empty states', async () => {
  // the stand-in's titles have no segments and no trailers
  for (const [tab, words] of [['segments', 'no segments'], ['trailers', 'no trailers']]) {
    const c = await openConsole(`/katalog/item/m001?tab=${tab}`, server.answer);
    await c.until(() => emptyStates(c).length > 0, `${tab}: the empty state`);
    assert.deepEqual(emptyStates(c), [words], tab);
    await c.close();
  }
});

test('K.C1: a series with no episodes yet is an empty state', async () => {
  const c = await openConsole('/katalog/item/s4?tab=episodes', server.answer);
  await c.until(() => emptyStates(c).length > 0, 'the empty state');
  assert.deepEqual(emptyStates(c), ['no episodes']);
  await c.close();
});
