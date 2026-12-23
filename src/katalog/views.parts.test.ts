import assert from 'node:assert/strict';
import { after, before, mock, test } from 'node:test';
import { openConsole, standIn, type Console } from '../../test/dom.ts';

// K.C1: the views' parts as they are drawn, against the harness's stand-in:
// what holds nothing yet is the design system's empty state; an action on one
// row is in the row's menu.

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
  assert.ok(!c.find('.nc-illu__description'), 'no instruction under the term');
  await c.close();
});

test('K.C1: processing with no step and no failed step says each as an empty state', async () => {
  const c = await openConsole('/katalog-manage/processing', empty.answer);
  await c.until(() => emptyStates(c).length === 2, 'the two empty states');
  assert.deepEqual(emptyStates(c), ['no steps', 'no failed steps']);
  // the steps' columns are not drawn over nothing: at a large text they are
  // wider than a phone, and the empty state stood past the frame with them
  assert.ok(!c.find('[aria-label="steps"]'), 'no columns over nothing');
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

/** The names of the items of the menu that is open. */
const menuItems = (c: Console) => c.all('[role="menuitem"]').map((i) => c.text(i));

test('a failed step’s row has retry in its menu, sent for that row, said by a toast', async () => {
  const c = await openConsole('/katalog-manage/processing', server.answer);
  const menu = () => c.button('actions for transcode, Vellmar Station, 2004');
  await c.until(menu, 'the row’s menu');
  assert.equal(c.all('button').filter((b) => c.text(b) === 'retry').length, 0, 'no button of its own');
  await c.click(menu());
  assert.deepEqual(menuItems(c), ['retry']);
  assert.equal(c.requests(/^mutation/).length, 0);
  await c.click(c.button('retry'));
  await c.until(() => c.text().includes('retried'), 'the toast');
  const sent = c.requests(/^mutation/);
  assert.equal(sent.length, 1);
  assert.match(sent[0].query, /retryStep/);
  assert.equal(sent[0].variables.s, 'transcode');
  await c.close();
});

test('a retry that fails is an error banner over the steps, and Esc closes the menu without sending', async () => {
  const c = await openConsole('/katalog-manage/processing', (a) => (/^mutation/.test(a.query) ? { status: 502 } : server.answer(a)));
  const menu = () => c.button('actions for transcode, Vellmar Station, 2004');
  await c.until(menu, 'the row’s menu');
  await c.click(menu());
  await c.press('Escape');
  assert.deepEqual(menuItems(c), []);
  assert.ok(document.activeElement === menu(), 'the focus is back on the menu’s button');
  assert.equal(c.requests(/^mutation/).length, 0);
  await c.click(menu());
  await c.click(c.button('retry'));
  await c.until(() => /couldn’t retry transcode/.test(c.text()), 'the banner');
  await c.close();
});

test('K.C21: processing reads nothing again while the window is out of sight, and once when it is back', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    const c = await openConsole('/katalog-manage/processing', server.answer);
    const reads = () => c.requests(/processingOverview/).length;
    await c.until(() => c.text().includes('failed steps'), 'the view');
    const sight = (state: string) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new window.Event('visibilitychange'));
    };
    // long enough for a debounced catalog event to have been read
    const pass = async (ms: number) => {
      const end = Date.now() + ms;
      await c.until(() => Date.now() > end);
    };
    const first = reads();
    sight('hidden');
    mock.timers.tick(30_000);
    await c.note({ type: 'item' });
    await pass(2300);
    assert.equal(reads(), first);
    sight('visible');
    await c.until(() => reads() === first + 1, 'read once');
    await pass(200);
    assert.equal(reads(), first + 1);
    await c.close();
  } finally {
    mock.timers.reset();
  }
});

/** The select of the filter bar's facet of this name; c.type takes it as it
 *  takes an input. */
const facet = (c: Console, name: string) =>
  c.all('.nc-filterbar__facet').find((f) => c.text(f.querySelector('.nc-filterbar__facet-label')) === name)?.querySelector('select') as unknown as HTMLInputElement;

test('K.C1: the titles list is narrowed by the design system’s filter bar, which counts and clears', async () => {
  const c = await openConsole('/katalog/', server.answer);
  const count = () => c.text(c.find('.nc-filterbar__count'));
  await c.until(() => /^\d+$/.test(count()), 'the count');
  assert.ok(c.find('input[type="search"][placeholder="search titles"]'));
  await c.until(() => c.all('.nc-filterbar__facet-label').length === 7, 'the facets, the libraries’ among them');
  assert.deepEqual(
    c.all('.nc-filterbar__facet-label').map((l) => c.text(l)),
    ['type', 'genre', 'year', 'library', 'match', 'has original', 'file'],
  );
  assert.equal((c.button('clear all') as HTMLButtonElement).disabled, true);
  // a year alone is counted as a filter: clear all takes it off
  await c.type(facet(c, 'year'), '2004');
  await c.until(() => c.asked.some((a) => a.variables?.year === 2004), 'the list of that year');
  assert.equal((c.button('clear all') as HTMLButtonElement).disabled, false);
  await c.click(c.button('clear all'));
  await c.until(() => facet(c, 'year').value === '', 'the year off');
  await c.close();
});

test('K.C1: processing’s step is a filter of its filter bar, and “retry all failed” asks for that step', async () => {
  const c = await openConsole('/katalog-manage/processing', server.answer);
  await c.until(() => c.button('actions for transcode, Vellmar Station, 2004'), 'the failed steps');
  await c.type(facet(c, 'step'), 'transcode');
  await c.until(() => c.asked.some((a) => a.variables?.step === 'transcode'), 'the list of that step');
  await c.click(c.button('retry all failed'));
  await c.click(c.button(/^retry [\d,]+$/, c.dialog()!));
  await c.until(() => c.requests(/retryFailed/).some((a) => /^mutation/.test(a.query)), 'the retry');
  assert.equal(c.requests(/^mutation/)[0].variables.s, 'transcode');
  await c.close();
});

test('K.C1: a person’s overview and a box of the delete dialog are the design system’s facts and checkbox', async () => {
  const p = await openConsole('/katalog/person/p1', server.answer);
  await p.until(() => p.find('[aria-label="overview"].nc-facts'), 'the facts');
  const names = p.all('[aria-label="overview"] .nc-facts__name').map((n) => p.text(n));
  assert.ok(names.includes('born') && names.includes('biography'), names.join());
  await p.close();
  const c = await openConsole('/katalog/item/m001', server.answer);
  await c.click(await c.until(() => c.button('delete'), 'the delete button'));
  await c.until(() => c.dialog() && c.all('.nc-checkbox--labelled', c.dialog()!).length === 2, 'the two boxes');
  // never an element to assert.equal: its failure would print the whole DOM
  assert.ok(!c.find('label label', c.dialog()!), 'no label in a label');
  await c.close();
});

test('K.C1: a time in a list is the date and how long ago, the exact time its title', async () => {
  for (const [path, lists] of [
    ['/katalog-manage/processing', ['failed steps']],
    ['/katalog-manage/attention', ['failed steps']],
    ['/katalog-manage/activity', ['activity']],
    ['/katalog-manage/scans', ['scans']],
  ] as const) {
    const c = await openConsole(path, server.answer);
    for (const name of lists) {
      // the list, not a toolbar of the same name
      const list = await c.until(() => c.find(`[aria-label="${name}"] time`)?.closest<HTMLElement>(`[aria-label="${name}"]`), `${path}: its dates`);
      const dates = c.all('.nc-cell-date:not(.nc-cell-date--empty)', list);
      assert.ok(dates.length > 0, `${path}: date cells`);
      for (const date of dates) {
        assert.match(c.find('time', date)?.getAttribute('title') ?? '', /\d{1,2}:\d\d/, `${path}: the exact time is reachable`);
        assert.ok(c.find('.nc-cell-date__rel', date), `${path}: how long ago`);
      }
      assert.doesNotMatch(c.text(list), /\d{4}, \d\d:\d\d/, `${path}: a time written out in a cell`);
    }
    await c.close();
  }
});

/** A button's state: whether it can be pressed, and whether it is busy. */
const pressable = (b: HTMLElement | null) => ({ off: !!(b as HTMLButtonElement | null)?.disabled, busy: b?.getAttribute('aria-busy') === 'true' });

/** The stand-in's answers, saying that retries are not available. */
const noRetries = async (a: Parameters<typeof server.answer>[0]) => {
  const answer = await server.answer(a);
  const data = answer.data as { retryPolicy?: object; processingOverview?: { retry: object } } | undefined;
  const off = { available: false, reason: 'the retry service is not running' };
  if (data?.retryPolicy) data.retryPolicy = { ...data.retryPolicy, ...off };
  if (data?.processingOverview) data.processingOverview.retry = { ...data.processingOverview.retry, ...off };
  return answer;
};

test('a failed step on a title’s steps tab has retry in its menu, sent for that step', async () => {
  const c = await openConsole('/katalog/item/m001?tab=steps', server.answer);
  const menu = () => c.button('actions for transcode');
  await c.until(menu, 'the step’s menu');
  await c.click(menu());
  assert.deepEqual(menuItems(c), ['retry']);
  await c.click(c.button('retry'));
  await c.until(() => c.requests(/^mutation/).length > 0, 'the retry');
  const [sent] = c.requests(/^mutation/);
  assert.match(sent.query, /retryStep/);
  assert.deepEqual(sent.variables, { i: 'm001', s: 'transcode' });
  await c.close();
});

test('where retries are unavailable the step’s menu cannot be opened, on a title’s steps tab', async () => {
  const c = await openConsole('/katalog/item/m001?tab=steps', noRetries);
  const menu = () => c.button('actions for transcode');
  await c.until(menu, 'the step’s menu');
  assert.deepEqual(pressable(menu()), { off: true, busy: false });
  await c.click(menu());
  assert.deepEqual(menuItems(c), []);
  await c.close();
});

test('where retries are unavailable the failed step’s menu cannot be opened', async () => {
  const c = await openConsole('/katalog-manage/processing', noRetries);
  const menu = () => c.button('actions for transcode, Vellmar Station, 2004');
  await c.until(menu, 'the row’s menu');
  assert.deepEqual(pressable(menu()), { off: true, busy: false });
  await c.click(menu());
  assert.deepEqual(menuItems(c), []);
  await c.close();
});

test('while a failed step’s retry is under way its menu is busy, and no other row’s', async () => {
  const c = await openConsole('/katalog-manage/processing', (a) => (/^mutation/.test(a.query) ? new Promise(() => {}) : server.answer(a)));
  const menu = () => c.button('actions for transcode, Vellmar Station, 2004');
  await c.until(menu, 'the row’s menu');
  await c.click(menu());
  await c.click(c.button('retry'));
  assert.deepEqual(pressable(menu()), { off: true, busy: true });
  const others = c.all('button[aria-label^="actions for"]').filter((b) => b !== menu());
  assert.ok(others.length > 0 && others.every((b) => !pressable(b).busy && !pressable(b).off), 'the other rows’ menus');
  await c.close();
});

test('K.C1: processing’s “clear all” takes the step off', async () => {
  const c = await openConsole('/katalog-manage/processing', server.answer);
  await c.until(() => c.button('actions for transcode, Vellmar Station, 2004'), 'the failed steps');
  await c.type(facet(c, 'step'), 'transcode');
  await c.until(() => c.asked.some((a) => a.variables?.step === 'transcode'), 'the list of that step');
  await c.click(c.button('clear all'));
  await c.until(() => facet(c, 'step').value === '', 'the step off');
  await c.click(c.button('retry all failed'));
  await c.click(c.button(/^retry [\d,]+$/, c.dialog()!));
  await c.until(() => c.requests(/retryFailed/).some((a) => /^mutation/.test(a.query)), 'the retry');
  assert.equal(c.requests(/^mutation/)[0].variables.s ?? null, null);
  await c.close();
});

test('a season’s toggle closes and opens its episodes', async () => {
  const c = await openConsole('/katalog/item/s1?tab=episodes', server.answer);
  await c.until(() => c.button('collapse season 1'), 'the season');
  const season = () => c.find('li[aria-label="season 1"]')!;
  const episodes = () => c.all('.kat__tree-episode', season()).length;
  assert.ok(episodes() > 0 && season().getAttribute('aria-expanded') === 'true', 'open at first');
  await c.click(c.button('collapse season 1'));
  assert.equal(episodes(), 0);
  assert.equal(season().getAttribute('aria-expanded'), 'false');
  await c.click(c.button('expand season 1'));
  assert.ok(episodes() > 0 && season().getAttribute('aria-expanded') === 'true', 'open again');
  await c.close();
});

test('K.C1: a series with no episodes yet is an empty state', async () => {
  const c = await openConsole('/katalog/item/s4?tab=episodes', server.answer);
  await c.until(() => emptyStates(c).length > 0, 'the empty state');
  assert.deepEqual(emptyStates(c), ['no episodes']);
  await c.close();
});
