import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SORT, NO_TITLES_FILTER, titlesFilterOf, titlesParamsOf, titlesSortOf } from '../lib/apps.ts';
import { TITLES_Q, effectiveFilter, matchText, noLibraries, noTitles, shownOf, titlesCount, titlesCsvUrl, titlesVariables } from './titles.ts';

const at = (query: string) => new URLSearchParams(query);

test('K.C4: the address holds the search, every filter that is set and the sort, a default left out', () => {
  const query = 'q=bunny&type=movie&genre=Drama&year=2008&library=movies&match=not-matched&original=no&file=gone&sort=year&dir=asc';
  assert.equal(titlesParamsOf(titlesFilterOf(at(query)), titlesSortOf(at(query))).toString(), query);
  assert.equal(titlesParamsOf(NO_TITLES_FILTER, DEFAULT_SORT).toString(), '');
  assert.equal(titlesParamsOf(NO_TITLES_FILTER, titlesSortOf(at('sort=added&dir=desc'))).toString(), '');
  // each column's first direction is its default: A first by title, else the newest and the largest
  assert.deepEqual(titlesSortOf(at('')), { sort: 'added', dir: 'desc' });
  assert.deepEqual(titlesSortOf(at('sort=title')), { sort: 'title', dir: 'asc' });
  assert.deepEqual(titlesSortOf(at('sort=original')), { sort: 'original', dir: 'desc' });
  assert.equal(titlesParamsOf(NO_TITLES_FILTER, { sort: 'title', dir: 'asc' }).toString(), 'sort=title');
  assert.equal(titlesParamsOf(NO_TITLES_FILTER, { sort: 'title', dir: 'desc' }).toString(), 'sort=title&dir=desc');
  assert.equal(titlesParamsOf(NO_TITLES_FILTER, { sort: 'added', dir: 'asc' }).toString(), 'dir=asc');
});

test('K.C4: a value in the address that a filter or the sort doesn’t have is ignored', () => {
  const f = titlesFilterOf(at('type=track&match=maybe&original=perhaps&file=here&year=soon&q=a%00b'));
  assert.deepEqual(f, { ...NO_TITLES_FILTER, search: 'ab' });
  assert.deepEqual(titlesSortOf(at('sort=rating&dir=sideways')), DEFAULT_SORT);
  assert.deepEqual(titlesSortOf(at('sort=year&dir=ASC')), { sort: 'year', dir: 'desc' });
});

test('K.C4: a genre or a library the catalog doesn’t have is ignored, and so is file while it has no libraries', () => {
  const asked = titlesFilterOf(at('genre=Polka&library=gone-library&file=gone&match=matched'));
  const libraries = [{ id: 'movies' }];
  assert.deepEqual(effectiveFilter(asked, { genres: ['Drama'], libraries, older: false }), { ...asked, genre: '', library: '' });
  assert.deepEqual(effectiveFilter(asked, { genres: ['Polka'], libraries: [], older: false }), { ...asked, library: '', file: '' });
  // while they aren't read yet, the address's values stay
  assert.deepEqual(effectiveFilter(asked, { genres: null, libraries: null, older: false }), asked);
  // an older katalog-manager takes no library, match or file
  assert.deepEqual(effectiveFilter(asked, { genres: null, libraries, older: true }), { ...asked, library: '', match: '', file: '' });
});

test('K.C4: titles is asked with the filters and the sort by the server’s names', () => {
  const f = titlesFilterOf(at('q=+bunny+&type=movie&genre=Drama&year=2008&library=movies&match=by-hand&original=no&file=gone'));
  assert.deepEqual(titlesVariables(f, { sort: 'package', dir: 'asc' }), {
    search: 'bunny', type: 'movie', genre: 'Drama', year: 2008, hasOriginal: false, missing: true, library: 'movies', match: 'BY_HAND',
    sort: 'PACKAGE_SIZE', descending: false,
  });
  assert.deepEqual(titlesVariables(NO_TITLES_FILTER, DEFAULT_SORT), {
    search: null, type: null, genre: null, year: null, hasOriginal: null, missing: null, library: null, match: null, sort: 'ADDED', descending: true,
  });
  // every variable asked is one of the query's, and the other way round
  const declared = [...TITLES_Q.slice(0, TITLES_Q.indexOf('{')).matchAll(/\$(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(declared, [...Object.keys(titlesVariables(NO_TITLES_FILTER, DEFAULT_SORT)), 'first', 'after', 'filtered']);
});

test('K.C4: titles.csv takes exactly the filters shown, by the names katalog-manager knows, and no other', () => {
  // the names getTitlesCSV accepts: it refuses any other
  const known = ['search', 'type', 'genre', 'year', 'hasOriginal', 'missing', 'library', 'match', 'sort', 'descending'];
  const all = titlesFilterOf(at('q=a%26b&type=movie&genre=Drama&year=2008&library=movies&match=not-matched&original=yes&file=gone'));
  const url = new URL(titlesCsvUrl('/api/manage/', titlesVariables(all, { sort: 'title', dir: 'asc' })), 'http://host.test');
  assert.equal(url.pathname, '/api/manage/titles.csv');
  assert.deepEqual([...url.searchParams.keys()], known);
  assert.equal(url.searchParams.get('search'), 'a&b');
  assert.equal(url.searchParams.get('match'), 'NOT_MATCHED');
  assert.equal(url.searchParams.get('missing'), 'true');
  assert.equal(url.searchParams.get('descending'), 'false');
  assert.equal(titlesCsvUrl('/api/manage', titlesVariables(NO_TITLES_FILTER, DEFAULT_SORT)), '/api/manage/titles.csv?sort=ADDED&descending=true');
});

test('K.C4: an older katalog-manager says it has no titles or no libraries, and nothing else reads as that', () => {
  assert.equal(noTitles('Unknown type "TitleMatch".; Unknown type "TitleSort".; Cannot query field "titles" on type "Query".'), true);
  assert.equal(noTitles('Cannot query field "titles" on type "Query".'), true);
  assert.equal(noTitles('Unknown type "TitleMatch".; Unknown type "TitleSort".; and 2 more'), true);
  for (const other of [null, undefined, '', 'katalog-manager 502', 'Cannot query field "titles" on type "Library".', 'Cannot query field "match" on type "Item".']) {
    assert.equal(noTitles(other), false, String(other));
  }
  assert.equal(noLibraries('Cannot query field "libraries" on type "Query".'), true);
  assert.equal(noLibraries('katalog-manager 502'), false);
});

test('K.C4: the count is of all that match, “2,644”, and “312 of 2,644” while something filters', () => {
  assert.equal(titlesCount(2644, null, false), '2,644');
  assert.equal(titlesCount(312, 2644, true), '312 of 2,644');
  assert.equal(titlesCount(0, 2644, true), '0 of 2,644');
  assert.equal(titlesCount(0, null, false), '0');
  assert.equal(titlesCount(null, null, false), undefined);
});

test('K.C4: under the table the rows shown of all that match, and show 50 more, what is left near the end', () => {
  assert.deepEqual(shownOf(50, 312, true, 50), { shown: '50 of 312', more: 'show 50 more' });
  assert.deepEqual(shownOf(300, 312, true, 50), { shown: '300 of 312', more: 'show 12 more' });
  assert.deepEqual(shownOf(312, 312, false, 50), { shown: '312 of 312', more: null });
  // a total behind the rows already shown never reads “51 of 50”
  assert.deepEqual(shownOf(51, 50, true, 50), { shown: '51 of 51', more: 'show 50 more' });
});

test('K.C4: a match reads matched, not matched or by hand, and a dash where a title has none', () => {
  assert.deepEqual(['MATCHED', 'NOT_MATCHED', 'BY_HAND', null, undefined, 'OTHER'].map(matchText), ['matched', 'not matched', 'by hand', '—', '—', 'unknown']);
});
