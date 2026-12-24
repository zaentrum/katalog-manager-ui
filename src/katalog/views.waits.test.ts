import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, mock, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// A title that waits says why, on its page, and no longer once it goes on.

type Server = Awaited<ReturnType<typeof standIn>>;
let waits: Server;
let plain: Server;
let odd: Server;
before(async () => {
  [waits, plain, odd] = await Promise.all([standIn('waits'), standIn(), standIn('waitsodd')]);
});
after(() => {
  waits.stop();
  plain.stop();
  odd.stop();
});
beforeEach(() => mock.timers.enable({ apis: ['setInterval'] }));
afterEach(() => mock.timers.reset());

const PATH = '/katalog/item/m001';
const FILE = 'The Glass Orchard (2011).de.srt';
const head = (c: Console) => c.find('.kat__obj-meta [aria-label="waiting"]');
const open = async (answer: (a: Asked) => Answered | Promise<Answered>, path = PATH) => {
  const c = await openConsole(path, answer);
  await c.until(() => c.find('.kat__obj-meta') && c.requests(/query ItemWaits\b/).length, 'the title');
  return c;
};
const facts = (c: Console) => c.text(head(c));

test('the head says what the title waits for and the file’s name; the raw details nowhere', async () => {
  const c = await open(waits.answer);
  await c.until(() => head(c), 'the wait');
  assert.equal(facts(c), `waits forstoragesubtitle file${FILE}`);
  assert.doesNotMatch(c.text(), /waits_for|subtitle_file/);
  await c.close();
});

test('once the title goes on the reason goes: on the catalog’s event for it, and by the timer without one', async () => {
  for (const how of ['event', 'timer'] as const) {
    let on = false;
    const c = await open((a) => (on ? plain.answer(a) : waits.answer(a)));
    await c.until(() => head(c), 'the wait');
    on = true;
    if (how === 'event') await c.note({ type: 'catalog.updated', itemId: 'm001' });
    else mock.timers.tick(10_000);
    await c.until(() => !head(c), `gone by the ${how}`);
    assert.doesNotMatch(c.text(), new RegExp('waits for'));
    await c.close();
  }
});

test('a title that waits for nothing is not read on the timer, and text that is no wait shows nothing', async () => {
  const c = await open(odd.answer);
  const n = c.requests(/query ItemWaits\b/).length;
  mock.timers.tick(30_000);
  await c.note({ type: 'catalog.updated', itemId: 'another' });
  assert.equal(c.requests(/query ItemWaits\b/).length, n);
  assert.ok(!head(c));
  assert.doesNotMatch(c.text(), /waits for|moonlight|gpu/);
  await c.close();
});

test('on the steps tab the step says it, once on the page', async () => {
  const c = await open(waits.answer, `${PATH}?tab=steps`);
  await c.until(() => c.find('ul[aria-label="steps"]'), 'the steps');
  await c.until(() => c.text(c.find('ul[aria-label="steps"]')).includes(FILE), 'the wait at its step');
  // not assert.equal: writing out the difference to an element of the page
  // takes longer than any run waits
  assert.ok(!head(c), 'the head says nothing on the steps tab');
  assert.equal(c.text().split(FILE).length - 1, 1);
  assert.equal(c.text().split('waits for').length - 1, 1);
  await c.close();
});
