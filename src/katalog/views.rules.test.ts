import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// The rules tab's ticked titles and its skip link, as the list changes under
// them. The stand-in answers; the report's list is cut to five of its titles
// here, which each test then moves, takes away or pages.

let server: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  server = await standIn();
});
after(() => server.stop());

interface Row {
  itemId: string;
  findings: { rule: string }[];
}

/** The list as the next read finds it. */
function list() {
  const state = {
    ids: [] as string[],
    gone: new Set<string>(),
    off: new Set<string>(),
    // the titles of one page: all of them by default
    page: 500,
    // the order of the five, by their place in the first answer
    order: [0, 1, 2, 3, 4],
    async answer(a: Asked): Promise<Answered> {
      // a check that changes nothing by itself: the view reads again
      if (a.query.includes('refreshCompliance')) return { data: { refreshCompliance: true } };
      if (!a.query.includes('query Rules(')) return server.answer(a);
      const res = await server.answer({ query: a.query, variables: { ...a.variables, first: 500, after: null } });
      const report = (res.data as { libraryCompliance: Record<string, unknown> }).libraryCompliance;
      const five = (report.rows as Row[]).slice(0, 5);
      state.ids = five.map((r) => r.itemId);
      // the first of them breaks one rule alone
      five[0] = { ...five[0], findings: five[0].findings.slice(0, 1) };
      const rows = state.order
        .map((i) => five[i])
        .filter((r) => !state.gone.has(r.itemId) && !r.findings.every((f) => state.off.has(f.rule)));
      const from = Number(a.variables.after ?? 0);
      report.rows = rows.slice(from, from + state.page);
      report.nextCursor = from + state.page < rows.length ? String(from + state.page) : null;
      for (const totals of [report.matching, report.queueable] as { titles: number }[]) totals.titles = rows.length;
      report.summary = (report.summary as { rule: string; evaluated: boolean }[]).map((s) => ({ ...s, evaluated: s.evaluated && !state.off.has(s.rule) }));
      return res;
    },
  };
  return state;
}

async function open() {
  const l = list();
  const c = await openConsole('/katalog-manage/rules', l.answer);
  const rows = () => c.all('.kat__scrollbox tbody tr[data-nc-item]');
  await c.until(() => rows().length > 0, 'the titles');
  const box = (i: number) => rows()[i].querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  // the rows read again, as after any check
  const checkAgain = async () => {
    const n = c.requests(/query Rules\(/).length;
    await c.click(c.button('check again'));
    await c.until(() => c.requests(/query Rules\(/).length > n, 'the read');
    await c.until(() => !c.find('[aria-busy="true"]'), 'the answer');
  };
  return { c, l, rows, box, checkAgain };
}

const toolbar = (c: Console) => c.text(c.find('.kat__seltool'));

/** A ticked title, then gone from the whole list: the fact stands alone. */
async function oneLeft() {
  const view = await open();
  const { c, l, box, checkAgain, rows } = view;
  await c.click(box(0));
  assert.match(toolbar(c), /selected 1/);
  l.gone.add(l.ids[0]);
  await checkAgain();
  await c.until(() => rows().length === 4, 'the title gone');
  assert.match(toolbar(c), /left the list ?1/);
  assert.doesNotMatch(toolbar(c), /selected 0/);
  return view;
}

test('left the list, with nothing ticked, goes with the next change of the filter', async () => {
  const { c } = await oneLeft();
  await c.type(c.field('kind') as HTMLInputElement, '');
  await c.until(() => !toolbar(c).includes('left the list'), 'the fact gone');
  await c.close();
});

test('left the list, with nothing ticked, goes with the next search', async () => {
  const { c } = await oneLeft();
  await c.type(c.find('input[placeholder="search titles"]') as HTMLInputElement, 'a');
  await c.until(() => !toolbar(c).includes('left the list'), 'the fact gone');
  await c.close();
});

test('left the list, with nothing ticked, goes with a rule picked in the summary', async () => {
  const { c } = await oneLeft();
  await c.click(c.find('button.kat__rulebtn'));
  await c.until(() => !toolbar(c).includes('left the list'), 'the fact gone');
  await c.close();
});

test('left the list, with nothing ticked, goes with a title sent to be processed again', async () => {
  const { c } = await oneLeft();
  // the first title the queue would take
  await c.click(c.all('.kat__scrollbox button[aria-label^="actions for "]').find((b) => !(b as HTMLButtonElement).disabled));
  await c.click(await c.until(() => c.button('process again'), 'the row’s menu'));
  assert.match(toolbar(c), /left the list/, 'the dialog opened sends nothing yet');
  await c.click(c.button('process 1 title again', c.dialog()!));
  await c.until(() => !c.dialog(), 'the send');
  assert.doesNotMatch(toolbar(c), /left the list/);
  await c.close();
});

test('a ticked title stays ticked while the rule it breaks is not judged, and is there again when it is', async () => {
  const { c, l, rows, box, checkAgain } = await open();
  await c.click(box(0));
  l.off.add((await l.answer(c.requests(/query Rules\(/)[0]).then((r) => (r.data as { libraryCompliance: { rows: Row[] } }).libraryCompliance.rows))[0].findings[0].rule);
  await checkAgain();
  await c.until(() => rows().length < 5, 'the titles of that rule gone from the list');
  assert.match(toolbar(c), /selected 1/);
  assert.doesNotMatch(toolbar(c), /left the list/);
  l.off.clear();
  await checkAgain();
  await c.until(() => rows().length === 5, 'the titles back');
  assert.equal(box(0).checked, true);
  await c.close();
});

test('a ticked title that moved to a page already read is not taken to have left by show more; a read of the whole list takes a gone one', async () => {
  const { c, l, rows, box, checkAgain } = await open();
  await checkAgain();
  await c.click(box(0));
  // another order: the ticked title is on the second page, not loaded
  l.page = 3;
  l.order = [1, 2, 3, 4, 0];
  const sort = c.all('.kat__scrollbox thead button').find((b) => c.text(b).startsWith('title'));
  await c.click(sort);
  await c.until(() => rows().length === 3, 'the first page');
  // it moves to the first page before the last one is read
  l.order = [0, 1, 2, 3, 4];
  await c.click(c.button('show more'));
  await c.until(() => !c.button('show more'), 'the last page');
  assert.match(toolbar(c), /selected 1/);
  assert.doesNotMatch(toolbar(c), /left the list/);
  // gone for good: the next read of every row at once says so
  l.page = 500;
  l.gone.add(l.ids[0]);
  await checkAgain();
  await c.until(() => toolbar(c).includes('left the list'), 'the fact');
  await c.close();
});

test('the skip link keeps the focus when a read empties the list, and still leads to the titles’ place', async () => {
  const { c, l, checkAgain } = await open();
  const link = () => c.all('a.nc-skiplink').find((a) => c.text(a) === 'skip to titles')!;
  const held = link();
  held.focus();
  assert.ok(document.activeElement === held);
  for (const id of l.ids) l.gone.add(id);
  await checkAgain();
  await c.until(() => !c.find('.kat__scrollbox'), 'the list empty');
  assert.ok(link() === held, 'the same link');
  assert.ok(document.activeElement === held, 'it has the focus');
  await c.click(held);
  const at = document.activeElement as HTMLElement;
  assert.equal(at.id, 'rules-titles');
  assert.equal(at.getAttribute('aria-label'), 'titles');
  await c.close();
});
