import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HAS_ORIGINAL_OPTIONS, hasOriginalVar, yearOptions } from './catalog.ts';

test('K.C1: the year filter offers any, then each year, and the year asked for whatever it is', () => {
  const now = new Date(2026, 5, 1);
  const years = yearOptions('', now);
  assert.deepEqual(years.slice(0, 3).map((o) => o.label), ['any', '2027', '2026']);
  assert.equal(years[0].value, '');
  assert.equal(years[years.length - 1].value, '1888');
  assert.equal(yearOptions('1987', now).length, years.length);
  assert.equal(yearOptions('1500', now).at(-1)!.value, '1500');
});

test('the has-original filter keeps every item, those with an original on disk, or those with none', () => {
  assert.deepEqual(
    HAS_ORIGINAL_OPTIONS.map((o) => [o.label, hasOriginalVar(o.value)]),
    [
      ['all', null],
      ['yes', true],
      ['no', false],
    ],
  );
  assert.equal(hasOriginalVar('maybe'), null);
});

