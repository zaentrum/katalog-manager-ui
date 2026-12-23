import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listCount, listNumbers, shownOf } from './lists.ts';

test('K.C4: the count is of all that match, “2,644”, and “312 of 2,644” while something filters', () => {
  assert.equal(listCount(2644, null, false), '2,644');
  assert.equal(listCount(312, 2644, true), '312 of 2,644');
  assert.equal(listCount(0, 2644, true), '0 of 2,644');
  assert.equal(listCount(0, null, false), '0');
  assert.equal(listCount(null, null, false), undefined);
});

test('K.C4: under the table the rows shown of all that match, and show 50 more, what is left near the end', () => {
  assert.deepEqual(shownOf(50, 312, true, 50), { shown: '50 of 312', more: 'show 50 more' });
  assert.deepEqual(shownOf(300, 312, true, 50), { shown: '300 of 312', more: 'show 12 more' });
  assert.deepEqual(shownOf(312, 312, false, 50), { shown: '312 of 312', more: null });
  // a total behind the rows already shown never reads “51 of 50”
  assert.deepEqual(shownOf(51, 50, true, 50), { shown: '51 of 51', more: 'show 50 more' });
});

const paged = (rows: number, total: number | null, next: string | null = null, all: number | null = null) => ({
  rows: new Array<number>(rows).fill(0),
  total,
  all,
  next,
  read: true,
});

test('K.C21: a list’s numbers are of the question asked now, and none while another is read', () => {
  const now = { current: true, older: false, filtering: true };
  assert.deepEqual(listNumbers(paged(50, 312, 'c', 2644), now), { matching: 312, count: '312 of 2,644', footer: { shown: '50 of 312', more: 'show 50 more' } });
  // fewer match than the rows shown: never “60 of 40”
  assert.deepEqual(listNumbers(paged(60, 40, null, 30), now), { matching: 60, count: '60 of 60', footer: { shown: '60 of 60', more: null } });
  const before = listNumbers(paged(50, 312, 'c', 2644), { ...now, current: false });
  assert.deepEqual([before.count, before.footer], [undefined, null]);
  // nothing to show: the count stands, no footer
  assert.deepEqual(listNumbers(paged(0, 0, null, 7), now), { matching: 0, count: '0 of 7', footer: null });
});

test('K.C21: one answer of an older katalog-manager that may hold more has no count, and says which rows these are', () => {
  const older = { current: true, older: true, filtering: false };
  assert.deepEqual(listNumbers(paged(200, null), older), { matching: null, count: undefined, footer: { shown: 'newest 200', more: null } });
  assert.deepEqual(listNumbers(paged(5, 5), older), { matching: 5, count: '5', footer: { shown: '5 of 5', more: null } });
  // without a count and not an older server: nothing is made up
  assert.equal(listNumbers(paged(5, null), { ...older, older: false }).footer, null);
});
