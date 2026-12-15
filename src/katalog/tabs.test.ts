import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COUNTED_TABS, countedTabFact, tabCount } from './tabs.ts';

test('a tab is its name alone and its count is a fact inside it', () => {
  assert.deepEqual(tabCount('steps', 5, 'en'), [{ name: 'steps', value: '5' }]);
  assert.deepEqual(countedTabFact('cast', 0, 'en'), [{ name: 'cast', value: '0' }]);
  assert.deepEqual(countedTabFact('media', 2500, 'en'), [{ name: 'segments', value: '2,500' }]);
  assert.deepEqual(countedTabFact('media', 2500, 'de'), [{ name: 'segments', value: '2.500' }]);
  for (const name of Object.values(COUNTED_TABS)) assert.ok(!/[()\d]/.test(name), name);
});
