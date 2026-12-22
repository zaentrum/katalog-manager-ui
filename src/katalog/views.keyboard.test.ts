import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn } from '../../test/dom.ts';

// The rules table by keyboard: Tab into it, the arrows from row to row, Space
// to tick. The table moves the focus and ticks by its own key handlers; Tab is
// the browser's, so the test walks the tab stops in their order.

let server: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  server = await standIn();
});
after(() => server.stop());

test('Tab reaches the titles table at one stop, the arrows move from row to row, and Space ticks two rows', async () => {
  const c = await openConsole('/katalog-manage/rules', server.answer);
  const rows = () => c.all('.kat__scrollbox tbody tr[data-nc-item]');
  await c.until(() => rows().length > 3, 'the titles');
  const stops = c.tabStops();
  const inTable = stops.filter((s) => s.closest('.kat__scrollbox tbody'));
  // the row Tab reaches, then its own controls; no other row is a stop
  // (elements are compared as booleans and row numbers: a failure that prints
  // a DOM node does not end)
  assert.ok(inTable[0] === rows()[0], 'Tab reaches the first row first');
  assert.equal(inTable.filter((s) => !rows()[0].contains(s)).length, 0, 'the rows are one tab stop');
  // Tab, one stop after another from the page's top
  for (const stop of stops.slice(0, stops.indexOf(inTable[0]) + 1)) stop.focus();
  const focused = () => rows().indexOf(document.activeElement as HTMLElement);
  assert.equal(focused(), 0);

  const ticked = () => rows().filter((r) => r.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked);
  // rows that can be ticked: a title processing again can't help has its box disabled
  const open = rows().filter((r) => !r.querySelector<HTMLInputElement>('input[type="checkbox"]')!.disabled);
  const numbers = (list: HTMLElement[]) => list.map((r) => rows().indexOf(r));
  const to = async (row: HTMLElement) => {
    for (let at = focused(); at !== rows().indexOf(row); at = focused()) {
      await c.press(at < rows().indexOf(row) ? 'ArrowDown' : 'ArrowUp');
      assert.notEqual(focused(), at, 'the arrow moves the focus');
    }
  };
  await to(open[0]);
  await c.press(' ');
  await to(open[1]);
  await c.press(' ');
  assert.deepEqual(numbers(ticked()), numbers([open[0], open[1]]));
  assert.match(c.text(), /selected 2/);
  await c.close();
});
