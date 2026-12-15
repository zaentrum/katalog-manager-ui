import assert from 'node:assert/strict';
import { test } from 'node:test';
import { found, matches, personOf, searchMessage, SEARCH_UNREACHABLE, userMenuLabel } from './portal.ts';

test('the person in the top bar: the name as written, else the account’s, the address under it', () => {
  assert.deepEqual(personOf({ name: 'Ada Example', email: 'ada@example.org' }), { name: 'Ada Example', email: 'ada@example.org' });
  assert.deepEqual(personOf({ preferred_username: 'admin' }), { name: 'admin' });
  assert.deepEqual(personOf({ email: 'ada@example.org' }), { name: 'ada@example.org' });
  assert.deepEqual(personOf(null), { name: 'you' });
  assert.equal(userMenuLabel('admin'), 'admin, user menu');
});

test('the search finds the tiles that can be opened, by name or description, under their spaces', () => {
  const answer = {
    spaces: [
      {
        key: 'media',
        title: 'media',
        tiles: [
          { key: 'catalog', title: 'catalog', description: 'Every title and its files', href: '/katalog/' },
          { key: 'admin', title: 'catalog admin', description: 'Scans, processing and rules', href: '/katalog-manage/' },
          { key: 'off', title: 'catalog off', description: '', href: '/off/', disabled: true },
        ],
      },
      { key: 'tools', title: '', tiles: [{ key: 'docs', title: 'docs', description: 'the catalog’s manual', href: 'https://docs.example/', open: 'newtab' }] },
      { key: 'empty', tiles: null },
    ],
  };
  assert.deepEqual(found(answer, ' CATALOG '), [
    {
      space: 'media',
      tiles: [
        { id: 'media/catalog', title: 'catalog', href: '/katalog/', newTab: false },
        { id: 'media/admin', title: 'catalog admin', href: '/katalog-manage/', newTab: false },
      ],
    },
    { space: 'tools', tiles: [{ id: 'tools/docs', title: 'docs', href: 'https://docs.example/', newTab: true }] },
  ]);
  assert.deepEqual(found(answer, 'scans'), [{ space: 'media', tiles: [{ id: 'media/admin', title: 'catalog admin', href: '/katalog-manage/', newTab: false }] }]);
  // no words, no answer: nothing
  assert.deepEqual(found(answer, '  '), []);
  assert.deepEqual(found(null, 'catalog'), []);
  assert.equal(matches({ title: 'catalog' }, ''), true);
});

test('the search says so only where the launchpad could not be read: not while it is read, not once it was', () => {
  assert.equal(SEARCH_UNREACHABLE, 'Can’t reach the portal.');
  assert.equal(searchMessage(null), SEARCH_UNREACHABLE);
  assert.equal(searchMessage(undefined), undefined);
  assert.equal(searchMessage({ spaces: [] }), undefined);
});
