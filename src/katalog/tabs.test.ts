import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COUNTED_TABS, tabCount, tabParts, withoutCounts } from './tabs.ts';

test('a tab is its name with its count beside it, a zero as "0", counts in the page’s language', () => {
  assert.deepEqual(tabCount('items', 5, 'en'), [{ name: 'items', value: '5' }]);
  assert.deepEqual(tabParts('cast', 0, 'en'), { name: 'cast', count: '0' });
  assert.deepEqual(tabParts('media', 2500, 'en'), { name: 'segments', count: '2,500' });
  assert.deepEqual(tabParts('media', 2500, 'de'), { name: 'segments', count: '2.500' });
  // rows not read yet: the name alone
  assert.deepEqual(tabParts('credits', null, 'en'), { name: 'credits', count: null });
  for (const name of Object.values(COUNTED_TABS)) assert.ok(!/[()\d]/.test(name), name);
});

test('the episodes and tracks tabs: the server’s count, a zero as "0", none as the name alone', () => {
  assert.deepEqual(tabParts('episodes', 0, 'en'), { name: 'episodes', count: '0' });
  assert.deepEqual(tabParts('tracks', 4, 'en'), { name: 'tracks', count: '4' });
  assert.deepEqual(tabParts('episodes', null, 'en'), { name: 'episodes', count: null });
  assert.deepEqual(tabParts('tracks', undefined, 'en'), { name: 'tracks', count: null });
});

test('only the refusal of the counts reads a title again without them', () => {
  assert.equal(withoutCounts('Cannot query field "episodeCount" on type "Item".; Cannot query field "trackCount" on type "Item".'), true);
  assert.equal(withoutCounts('Cannot query field "trackCount" on type "Item".'), true);
  assert.equal(withoutCounts('the tracks could not be counted'), false);
  assert.equal(withoutCounts(null), false);
});
