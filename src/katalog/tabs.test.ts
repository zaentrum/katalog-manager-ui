import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COUNTED_TABS, tabCount, tabName, tabParts } from './tabs.ts';

test('a tab is its name with its count beside it, a zero as "0", counts in the page’s language', () => {
  assert.deepEqual(tabCount('items', 5, 'en'), [{ name: 'items', value: '5' }]);
  assert.deepEqual(tabParts('cast', 0, 'en'), { name: 'cast', count: '0' });
  assert.deepEqual(tabParts('media', 2500, 'en'), { name: 'segments', count: '2,500' });
  assert.deepEqual(tabParts('media', 2500, 'de'), { name: 'segments', count: '2.500' });
  // rows not read yet: the name alone
  assert.deepEqual(tabParts('credits', null, 'en'), { name: 'credits', count: null });
  assert.equal(tabName('steps', 5, 'en'), 'steps, 5');
  assert.equal(tabName('credits', undefined, 'en'), 'credits');
  for (const name of Object.values(COUNTED_TABS)) assert.ok(!/[()\d]/.test(name), name);
});
