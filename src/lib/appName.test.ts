import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CATALOG_ADMIN, appName } from './appName.ts';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('H.C8 the catalog’s second app is called catalog admin, a name that fits a tile', () => {
  assert.equal(appName(true), 'catalog admin');
  assert.equal(CATALOG_ADMIN, 'catalog admin');
  // The narrowest tile holds 15 characters of a name.
  assert.ok(CATALOG_ADMIN.length <= 15);
  // The other app keeps the name it has.
  assert.equal(appName(false), 'katalog');
});

test('H.C8 the app’s own heading and its name in its top bar are that name', () => {
  // Both take the name from one place, so they can't differ from each other.
  assert.match(read('src/App.tsx'), /sh__crumb">\/ \{appName\(MODE === 'manage'\)\}</);
  assert.match(read('src/katalog/KatalogLayout.tsx'), /\{appName\(manage\)\}/);
  // The old name is on no screen.
  for (const file of ['src/App.tsx', 'src/katalog/KatalogLayout.tsx']) assert.doesNotMatch(read(file), /'catalog management'/, file);
});
