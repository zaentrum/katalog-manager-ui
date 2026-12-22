import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAGE_MOST, PAGE_ROWS, PagedList, type Ask, type Page } from './paged.ts';

interface Row {
  id: string;
}
const row = (id: string): Row => ({ id });
const rows = (n: number, from = 1) => Array.from({ length: n }, (_, i) => row(`t${from + i}`));
const ids = (r: readonly Row[]) => r.map((x) => x.id);

/** A server's answers, held until the test gives them: each read is one entry
 *  in asked, answered or failed by the test. */
function held() {
  const asked: { ask: Ask; give: (p: Partial<Page<Row>>) => Promise<void>; fail: (message: string, code?: string) => Promise<void> }[] = [];
  const tick = () => new Promise<void>((r) => setImmediate(r));
  const reader = (ask: Ask) =>
    new Promise<Page<Row>>((resolve, reject) => {
      asked.push({
        ask,
        async give(p) {
          resolve({ rows: [], total: 0, nextCursor: null, ...p });
          await tick();
        },
        async fail(message, code) {
          reject(Object.assign(new Error(message), { code }));
          await tick();
        },
      });
    });
  return { asked, reader };
}
const list = () => new PagedList<Row>((r) => r.id, (e) => (e as { code?: string }).code === 'BAD_CURSOR');

/** A list of one question with its first page read: 50 of 120. */
async function first() {
  const l = list();
  const s = held();
  l.show('a', s.reader);
  await s.asked[0].give({ rows: rows(50), total: 120, nextCursor: 'c50', all: 2644 });
  return { l, s };
}

test('K.C4: a list reads 50 rows, and show more adds the next 50 after the cursor', async () => {
  assert.equal(PAGE_ROWS, 50);
  const { l, s } = await first();
  assert.deepEqual(s.asked[0].ask, { first: 50, after: null });
  assert.equal(l.snapshot().rows.length, 50);
  assert.equal(l.snapshot().total, 120);
  assert.equal(l.snapshot().all, 2644);
  l.more();
  assert.deepEqual(s.asked[1].ask, { first: 50, after: 'c50' });
  assert.equal(l.snapshot().moreAsked, true);
  await s.asked[1].give({ rows: rows(50, 51), total: 120, nextCursor: 'c100' });
  assert.equal(l.snapshot().rows.length, 100);
  assert.equal(l.snapshot().next, 'c100');
  assert.equal(l.snapshot().moreAsked, false);
  // the count of all is the first page's: a next page doesn't ask for it
  assert.equal(l.snapshot().all, 2644);
});

test('K.C4: show more pressed twice asks once', async () => {
  const { l, s } = await first();
  l.more();
  l.more();
  await s.asked[1].give({ rows: rows(50, 51), total: 120, nextCursor: 'c100' });
  assert.equal(s.asked.length, 2);
});

test('K.C4: a title that moved between two pages is not shown twice', async () => {
  const { l, s } = await first();
  l.more();
  await s.asked[1].give({ rows: [row('t50'), row('t7'), row('t51')], total: 120, nextCursor: 'c100' });
  assert.deepEqual(ids(l.snapshot().rows).slice(48), ['t49', 't50', 't51']);
});

test('K.C4: another question while a next page is on its way mixes no two lists', async () => {
  const { l, s } = await first();
  l.more();
  l.show('b', s.reader);
  // the old rows stay until the new ones are there, and take no next page
  assert.equal(l.snapshot().of, 'a');
  assert.equal(l.snapshot().want, 'b');
  l.more();
  assert.equal(s.asked.length, 3);
  await s.asked[2].give({ rows: [row('b1'), row('b2')], total: 2, nextCursor: null });
  // the earlier question's answer comes late, and is dropped
  await s.asked[1].give({ rows: rows(50, 51), total: 120, nextCursor: 'c100' });
  assert.deepEqual(ids(l.snapshot().rows), ['b1', 'b2']);
  assert.equal(l.snapshot().of, 'b');
  assert.equal(l.snapshot().total, 2);
  assert.equal(l.snapshot().next, null);
  assert.equal(l.snapshot().moreAsked, false);
});

test('K.C4: an earlier question answered after a later one is dropped, its failure too', async () => {
  const l = list();
  const s = held();
  l.show('a', s.reader);
  l.show('b', s.reader);
  await s.asked[1].give({ rows: [row('b1')], total: 1 });
  await s.asked[0].fail('katalog-manager 502');
  assert.deepEqual(ids(l.snapshot().rows), ['b1']);
  assert.equal(l.snapshot().error, null);
});

test('K.C4: a page that fails leaves the rows, and is asked for again after the same cursor', async () => {
  const { l, s } = await first();
  l.more();
  await s.asked[1].fail('katalog-manager 502');
  assert.equal(l.snapshot().rows.length, 50);
  assert.equal(l.snapshot().moreError, 'katalog-manager 502');
  assert.equal(l.snapshot().error, null);
  l.more();
  assert.equal(l.snapshot().moreError, null);
  assert.deepEqual(s.asked[2].ask, { first: 50, after: 'c50' });
  await s.asked[2].give({ rows: rows(50, 51), total: 120, nextCursor: 'c100' });
  assert.equal(l.snapshot().rows.length, 100);
});

test('K.C4: a cursor the server refuses reads the list from the top, with the next page’s rows', async () => {
  const { l, s } = await first();
  l.more();
  await s.asked[1].fail('after is a cursor of another version', 'BAD_CURSOR');
  assert.equal(l.snapshot().moreError, null);
  assert.deepEqual(s.asked[2].ask, { first: 100, after: null });
  await s.asked[2].give({ rows: rows(100), total: 120, nextCursor: 'c100' });
  assert.equal(l.snapshot().rows.length, 100);
});

test('K.C4: a refresh reads as many rows as are shown, at most 200 at once, and keeps them all', async () => {
  assert.equal(PAGE_MOST, 200);
  const l = list();
  const s = held();
  l.show('a', s.reader);
  await s.asked[0].give({ rows: rows(50), total: 400, nextCursor: 'c' });
  for (let page = 1; page < 5; page++) {
    l.more();
    await s.asked[page].give({ rows: rows(50, page * 50 + 1), total: 400, nextCursor: 'c' });
  }
  assert.equal(l.snapshot().rows.length, 250);
  l.refresh();
  assert.deepEqual(s.asked[5].ask, { first: 200, after: null });
  await s.asked[5].give({ rows: rows(200), total: 401, nextCursor: 'c200' });
  // nothing is put in place before every row is there
  assert.equal(l.snapshot().total, 400);
  assert.deepEqual(s.asked[6].ask, { first: 50, after: 'c200' });
  await s.asked[6].give({ rows: rows(50, 201), total: 401, nextCursor: 'c250' });
  assert.equal(l.snapshot().rows.length, 250);
  assert.equal(l.snapshot().total, 401);
  assert.equal(l.snapshot().next, 'c250');
});

test('K.C4: show more pressed while a refresh is read waits for it, and goes on from its cursor', async () => {
  const { l, s } = await first();
  l.refresh();
  l.more();
  assert.equal(s.asked.length, 2);
  assert.equal(l.snapshot().moreAsked, true);
  await s.asked[1].give({ rows: rows(50), total: 121, nextCursor: 'new50' });
  assert.deepEqual(s.asked[2].ask, { first: 50, after: 'new50' });
  await s.asked[2].give({ rows: rows(50, 51), total: 121, nextCursor: 'c100' });
  assert.equal(l.snapshot().rows.length, 100);
});

test('K.C4: a change while a next page is read is read after it, with the added rows', async () => {
  const { l, s } = await first();
  l.more();
  l.refresh();
  l.refresh();
  assert.equal(s.asked.length, 2);
  await s.asked[1].give({ rows: rows(50, 51), total: 120, nextCursor: 'c100' });
  assert.deepEqual(s.asked[2].ask, { first: 100, after: null });
  await s.asked[2].give({ rows: rows(100), total: 120, nextCursor: 'c100' });
  assert.equal(s.asked.length, 3);
  assert.equal(l.snapshot().reading, null);
});

test('K.C4: a refresh that fails leaves the rows, and the next one takes the failure back', async () => {
  const { l, s } = await first();
  l.refresh();
  await s.asked[1].fail('katalog-manager 502');
  assert.equal(l.snapshot().rows.length, 50);
  assert.equal(l.snapshot().read, true);
  assert.equal(l.snapshot().error, 'katalog-manager 502');
  l.refresh();
  await s.asked[2].give({ rows: rows(50), total: 120, nextCursor: 'c50' });
  assert.equal(l.snapshot().error, null);
});

test('K.C4: a first page that fails shows no rows of the question before', async () => {
  const { l, s } = await first();
  l.show('b', s.reader);
  await s.asked[1].fail('katalog-manager 502');
  assert.equal(l.snapshot().rows.length, 0);
  assert.equal(l.snapshot().read, false);
  assert.equal(l.snapshot().error, 'katalog-manager 502');
});

test('K.C4: a list that was left takes no answer, and reads again when it is shown', async () => {
  const l = list();
  const s = held();
  l.show('a', s.reader);
  l.stop();
  await s.asked[0].give({ rows: rows(50), total: 50 });
  assert.equal(l.snapshot().rows.length, 0);
  l.refresh();
  assert.equal(s.asked.length, 1);
  l.show('a', s.reader);
  await s.asked[1].give({ rows: rows(50), total: 50 });
  assert.equal(l.snapshot().rows.length, 50);
});
