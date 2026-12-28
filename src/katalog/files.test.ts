import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askPlaced, fileKind, noPlaces, oneText, placeOf, withoutPlaces } from './files.ts';
import { LEFTOVERS_Q, folderText, partlyRemoved, unreadFolders, type Leftover } from './leftovers.ts';

test('K_C39 a file is shown by what the server says of it: its storage and the path within it', () => {
  assert.deepEqual(placeOf('/var/lib/katalog-volumes/archive/movies/a.mkv', 'archive', 'movies/a.mkv'), { storage: 'archive', path: 'movies/a.mkv' });
  // on no storage, as it is
  assert.deepEqual(placeOf('/elsewhere/a.mkv', null, '/elsewhere/a.mkv'), { storage: null, path: '/elsewhere/a.mkv' });
});

test('K_C39 of a server that does not say it, only the media mount is read off the path', () => {
  assert.deepEqual(placeOf('/var/lib/katalog/movies/a.mkv'), { storage: 'media', path: 'movies/a.mkv' });
  assert.deepEqual(placeOf('/var/lib/katalog'), { storage: 'media', path: '' });
  // a further volume's name and mount are the server's to say: it stands whole
  assert.deepEqual(placeOf('/var/lib/katalog-volumes/archive/a.mkv'), { storage: null, path: '/var/lib/katalog-volumes/archive/a.mkv' });
});

test('K_C39 in one text a file is written as a library’s folder is', () => {
  assert.equal(oneText({ storage: 'media', path: 'movies/a.mkv' }), 'media:/movies/a.mkv');
  assert.equal(oneText({ storage: null, path: '/elsewhere/a.mkv' }), '/elsewhere/a.mkv');
});

test('K_C39 the kinds are the list’s: never primary, and the catalog’s original is a deleted one', () => {
  assert.deepEqual([null, 'primary', 'packaged', 'trailer', 'original', 'sample'].map(fileKind), ['original', 'original', 'package', 'trailer', 'deleted original', 'other']);
});

test('K_C39 a server that refuses the places is asked again without them', async () => {
  const refusal = 'Cannot query field "storage" on type "Leftover".';
  assert.ok(noPlaces(refusal));
  // every type that has a place: a title's page is refused on the diagnostics
  // alone where the title has no file
  for (const [field, type] of [['storagePath', 'PlaybackAsset'], ['sourceStorage', 'ItemDiagnostics'], ['unreadFolders', 'LeftoverPage'], ['unreadFolders', 'LeftoverRemoval']]) {
    assert.ok(noPlaces(`Cannot query field "${field}" on type "${type}".`), type);
  }
  assert.ok(!noPlaces('Cannot query field "leftovers" on type "Query".'));
  assert.doesNotMatch(withoutPlaces(LEFTOVERS_Q), /storage|unreadFolders/);
  assert.match(withoutPlaces(LEFTOVERS_Q), /total unread rows \{ titleId title removedAt kind path sizeBytes/);

  const sent: string[] = [];
  const old = async <T>(q: string): Promise<T> => {
    sent.push(q);
    if (q.includes('storage')) throw new Error(refusal);
    return 'read' as T;
  };
  assert.equal(await askPlaced<string>(old, LEFTOVERS_Q, {}), 'read');
  assert.equal(sent.length, 2);
  await assert.rejects(askPlaced(async () => Promise.reject(new Error('katalog-manager 502')), LEFTOVERS_Q, {}), /502/);
});

test('K_C39 a leftover’s folder, a kept one and one that was not read are written so', () => {
  const path = '/var/lib/katalog-volumes/archive/movies/a';
  assert.equal(folderText({ path, storage: 'archive', storagePath: 'movies/a' }), 'archive:/movies/a');
  assert.deepEqual(unreadFolders({ unread: [path], unreadFolders: ['archive:/movies/a'] }), ['archive:/movies/a']);
  assert.deepEqual(unreadFolders({ unread: ['/var/lib/katalog/movies/b'] }), ['media:/movies/b']);

  const row: Leftover = { titleId: 't', title: 'Dunmarch', removedAt: null, kind: 'PACKAGE', path, storage: 'archive', storagePath: 'movies/a', sizeBytes: 1, state: 'REMOVABLE', detail: null };
  const partly = partlyRemoved([row], { removed: 0, bytes: 0, kept: [{ path, storage: 'archive', storagePath: 'movies/a', state: 'LINK', detail: null }], unread: [] });
  assert.equal(partly?.facts.find((f) => f.name === 'kept')?.value, 'archive:/movies/a');
});
