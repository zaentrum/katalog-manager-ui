import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bytesText,
  changesOf,
  editable,
  formOf,
  freeVolumes,
  hasStoragesPage,
  heldText,
  layoutOf,
  leaveFreeOf,
  leaveFreeText,
  newTitlesText,
  noStorages,
  removable,
  saidByServer,
  stateOf,
  whenFullText,
  type Probe,
  type Storage,
} from './storages.ts';

const storage = (more: Partial<Storage> = {}): Storage => ({
  name: 'fast', newTitles: false, leaveFree: 5, whenFull: 'wait', state: 'CONNECTED', since: '2026-12-29T08:00:00Z',
  sizeBytes: 2e12, freeBytes: 1.4e12, promisedBytes: 0, movies: 0, episodes: 0, titles: 0, ...more,
});
// as the one storage of an installation answers: without its fields
const only = storage({ name: 'media', newTitles: null, leaveFree: null, whenFull: null, state: null, since: null, promisedBytes: null });

const probe = (volumes: string[], layout: string | null): Probe => ({
  storages: [{ name: 'media' }],
  folderChoices: { folders: volumes.map((volume) => ({ volume })) },
  settings: layout === null ? [] : [{ id: 'l', key: 'library.layout', valueText: layout }],
});

test('the page is there only while a further volume is mounted and the layout is v2', () => {
  assert.equal(hasStoragesPage(probe(['media', 'fast'], 'v2')), true);
  assert.equal(hasStoragesPage(probe(['media'], 'v2')), false);
  assert.equal(hasStoragesPage(probe(['media', 'fast'], 'legacy')), false);
  assert.equal(hasStoragesPage(probe(['media', 'fast'], null)), false);
  assert.equal(hasStoragesPage(probe(['fast'], 'v2')), true);
});

test('the layout is read as the catalog reads it: trimmed, any case, the lowest id of a key held twice, else legacy', () => {
  const row = (id: string, valueText: string | null, key = 'library.layout') => ({ id, key, valueText });
  assert.equal(layoutOf([row('a', ' V2 ', ' library.layout ')]), 'v2');
  assert.equal(layoutOf([row('b', 'legacy'), row('a', 'v2')]), 'v2');
  assert.equal(layoutOf([row('a', 'legacy'), row('b', 'v2')]), 'legacy');
  assert.equal(layoutOf([row('a', 'v3')]), 'legacy');
  assert.equal(layoutOf([row('a', null)]), 'legacy');
  assert.equal(layoutOf([row('a', 'v2', 'library.originals')]), 'legacy');
});

test('a katalog-manager that knows no storages is told by its refusal, nothing else is', () => {
  assert.equal(noStorages('Cannot query field "storages" on type "Query".; Cannot query field "folderChoices" on type "Query".'), true);
  assert.equal(noStorages('the storages could not be read: connection refused'), false);
  assert.equal(noStorages('Cannot query field "storage" on type "Item".'), false);
  assert.equal(noStorages(null), false);
});

test('add storage offers the mounted volumes that are no storage', () => {
  const volumes = { folders: ['archive', 'fast', 'media'].map((volume) => ({ volume })) };
  assert.deepEqual(freeVolumes(volumes, [{ name: 'media' }, { name: 'fast' }]), ['archive']);
  assert.deepEqual(freeVolumes(volumes, []), ['archive', 'fast']);
  assert.deepEqual(freeVolumes({ folders: [{ volume: 'media' }] }, [{ name: 'media' }]), []);
});

test('each state is one word, and away is critical', () => {
  assert.deepEqual(stateOf({ state: 'CONNECTED' }), { state: 'success', text: 'connected' });
  assert.deepEqual(stateOf({ state: 'NEARLY_FULL' }), { state: 'warning', text: 'nearly full' });
  assert.deepEqual(stateOf({ state: 'FULL' }), { state: 'warning', text: 'full' });
  assert.deepEqual(stateOf({ state: 'AWAY' }), { state: 'error', text: 'away' });
  assert.equal(stateOf({ state: null }), null);
});

test('what a row says: sizes, the per cent, what new titles do, the titles; a dash for what a storage never said', () => {
  assert.equal(bytesText(null), '—');
  assert.equal(bytesText(0), '0\u00a0MB');
  assert.equal(bytesText(1.4e12), '1.4\u00a0TB');
  assert.equal(leaveFreeText({ leaveFree: 5 }), '5\u00a0%');
  assert.equal(leaveFreeText({ leaveFree: null }), '—');
  assert.equal(newTitlesText({ newTitles: true }), 'yes');
  assert.equal(newTitlesText({ newTitles: false }), 'no');
  assert.equal(newTitlesText(only), '—');
  assert.equal(whenFullText({ newTitles: true, whenFull: 'wait' }), 'wait');
  assert.equal(whenFullText({ newTitles: true, whenFull: 'media' }), 'media');
  // one that takes no new titles has no say in what they do
  assert.equal(whenFullText({ newTitles: false, whenFull: 'media' }), '—');
  assert.equal(whenFullText(only), '—');
  // movies and episodes, a series not counted
  assert.equal(heldText({ movies: 2000, episodes: 3 }), '2,003');
});

test('edit and remove: none with one storage, no remove for a storage with a title or for the first', () => {
  assert.equal(editable(only), false);
  assert.equal(removable(only), false);
  assert.equal(removable(storage()), true);
  assert.equal(removable(storage({ titles: 1 })), false);
  // a series alone is a title too: the column counts none, and it stays
  assert.equal(removable(storage({ titles: 1, movies: 0, episodes: 0 })), false);
  assert.equal(removable(storage({ name: 'media' })), false);
});

test('a save sends what differs alone; new titles only when ticked anew', () => {
  const was = storage();
  assert.equal(changesOf(was, formOf(was)), null);
  assert.deepEqual(changesOf(was, { ...formOf(was), newTitles: true }), { name: 'fast', newTitles: true });
  assert.deepEqual(changesOf(was, { ...formOf(was), leaveFree: ' 10 ' }), { name: 'fast', leaveFree: 10 });
  assert.deepEqual(changesOf(was, { ...formOf(was), whenFull: 'media' }), { name: 'fast', whenFull: 'media' });
  const taking = storage({ newTitles: true });
  assert.equal(changesOf(taking, formOf(taking)), null);
  assert.deepEqual(changesOf(taking, { ...formOf(taking), leaveFree: '6' }), { name: 'fast', leaveFree: 6 });
});

test('the per cent is a whole number', () => {
  assert.equal(leaveFreeOf('5'), 5);
  assert.equal(leaveFreeOf(' 50 '), 50);
  assert.equal(leaveFreeOf('0'), 0);
  for (const text of ['', '5.5', '-1', '5 %', 'five', '1e2']) assert.equal(leaveFreeOf(text), null, text);
});

test('the catalog’s own refusals are its answer; a busy or failed catalog and a failed request are not', () => {
  for (const code of ['VOLUME_UNKNOWN', 'STORAGE_IN_USE', 'STORAGE_MARKED', 'STORAGE_UNFIT', 'STORAGE_AWAY', 'STORAGE_HOLDS_TITLES', 'NOT_FOUND', 'UNAVAILABLE', 'LAYOUT_LEGACY', 'BAD_INPUT']) {
    assert.equal(saidByServer(code), true, code);
  }
  for (const code of ['CATALOG_BUSY', 'CATALOG_FAILED', null]) assert.equal(saidByServer(code), false, String(code));
});
