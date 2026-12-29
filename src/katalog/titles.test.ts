import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SORT, NO_TITLES_FILTER, VIEW_SORTS, titlesFilterOf, titlesParamsOf, titlesSortOf } from '../lib/apps.ts';
import { OTHER_COUNT_Q, TITLES_Q, effectiveFilter, matchText, noLibraries, titlesCsvUrl, titlesVariables } from './titles.ts';

const at = (query: string) => new URLSearchParams(query);

test('K.C34: the address holds the search, every filter that is set and the sort, a default left out', () => {
  const query = 'q=bunny&genre=Drama&year=2008&library=movies&match=not-matched&original=no&file=gone&sort=year&dir=asc';
  assert.equal(titlesParamsOf(titlesFilterOf(at(query), 'movies'), titlesSortOf(at(query), 'movies')).toString(), query);
  assert.equal(titlesParamsOf(NO_TITLES_FILTER, DEFAULT_SORT).toString(), '');
  assert.equal(titlesParamsOf(NO_TITLES_FILTER, titlesSortOf(at('sort=added&dir=desc'), 'movies')).toString(), '');
  // each column's first direction is its default: A first by title, else the newest and the largest
  assert.deepEqual(titlesSortOf(at(''), 'movies'), { sort: 'added', dir: 'desc' });
  assert.deepEqual(titlesSortOf(at('sort=title'), 'movies'), { sort: 'title', dir: 'asc' });
  assert.deepEqual(titlesSortOf(at('sort=original'), 'other'), { sort: 'original', dir: 'desc' });
  assert.equal(titlesParamsOf(NO_TITLES_FILTER, { sort: 'title', dir: 'asc' }).toString(), 'sort=title');
  assert.equal(titlesParamsOf(NO_TITLES_FILTER, { sort: 'title', dir: 'desc' }).toString(), 'sort=title&dir=desc');
  assert.equal(titlesParamsOf(NO_TITLES_FILTER, { sort: 'added', dir: 'asc' }).toString(), 'dir=asc');
});

test('K.C34: each view sorts by its own columns, and a value it doesn’t have is ignored', () => {
  assert.deepEqual(VIEW_SORTS.movies, ['added', 'title', 'year', 'original', 'package']);
  assert.deepEqual(VIEW_SORTS.other, VIEW_SORTS.movies);
  assert.deepEqual(VIEW_SORTS.series, ['added', 'title', 'year', 'seasons', 'episodes', 'gaps', 'ready', 'gone', 'size']);
  for (const sort of ['seasons', 'episodes', 'gaps', 'ready', 'gone', 'size']) {
    assert.equal(titlesSortOf(at(`sort=${sort}`), 'series').sort, sort);
    assert.equal(titlesSortOf(at(`sort=${sort}`), 'movies').sort, 'added', sort);
  }
  assert.equal(titlesSortOf(at('sort=original'), 'series').sort, 'added');
  const f = titlesFilterOf(at('type=movie&match=maybe&original=perhaps&file=here&year=soon&q=a%00b'), 'other');
  assert.deepEqual(f, { ...NO_TITLES_FILTER, search: 'ab' });
  assert.deepEqual(titlesSortOf(at('sort=rating&dir=sideways'), 'movies'), DEFAULT_SORT);
  assert.deepEqual(titlesSortOf(at('sort=year&dir=ASC'), 'movies'), { sort: 'year', dir: 'desc' });
});

test('K.C34: a genre or a library the catalog doesn’t have is ignored, and so is file while it has no libraries', () => {
  const asked = titlesFilterOf(at('genre=Polka&library=gone-library&file=gone&match=matched'), 'movies');
  const libraries = [{ id: 'movies' }];
  assert.deepEqual(effectiveFilter(asked, { genres: ['Drama'], libraries }), { ...asked, genre: '', library: '' });
  assert.deepEqual(effectiveFilter(asked, { genres: ['Polka'], libraries: [] }), { ...asked, library: '', file: '' });
  // while they aren't read yet, the address's values stay
  assert.deepEqual(effectiveFilter(asked, { genres: null, libraries: null }), asked);
});

test('K.C34: titles is asked with the view, the filters and the sort by the server’s names', () => {
  const f = titlesFilterOf(at('q=+bunny+&genre=Drama&year=2008&library=movies&match=by-hand&original=no&file=gone'), 'movies');
  assert.deepEqual(titlesVariables('movies', f, { sort: 'package', dir: 'asc' }), {
    view: 'MOVIES', search: 'bunny', type: null, genre: 'Drama', year: 2008, hasOriginal: false, missing: true, library: 'movies', match: 'BY_HAND',
    sort: 'PACKAGE_SIZE', descending: false,
  });
  assert.deepEqual(titlesVariables('other', { ...NO_TITLES_FILTER, type: 'album' }, DEFAULT_SORT), {
    view: 'OTHER', search: null, type: 'album', genre: null, year: null, hasOriginal: null, missing: null, library: null, match: null, sort: 'ADDED', descending: true,
  });
  assert.deepEqual(
    VIEW_SORTS.series.map((sort) => titlesVariables('series', NO_TITLES_FILTER, { sort, dir: 'desc' }).sort),
    ['ADDED', 'TITLE', 'YEAR', 'SEASONS', 'EPISODES', 'GAPS', 'READY_EPISODES', 'GONE_EPISODES', 'EPISODES_SIZE'],
  );
  // every variable asked is one of the query's, and the other way round
  const declared = [...TITLES_Q.slice(0, TITLES_Q.indexOf('{')).matchAll(/\$(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(declared, [...Object.keys(titlesVariables('series', NO_TITLES_FILTER, DEFAULT_SORT)), 'first', 'after', 'filtered']);
  assert.match(TITLES_Q, /\$view: TitleView/);
  assert.match(TITLES_Q, /all: titles\(view: \$view, first: 1\) @include\(if: \$filtered\)/);
  assert.equal(OTHER_COUNT_Q, '{ titles(view: OTHER, first: 1) { total } }');
});

test('K.C34: a row asks for the title’s status and a series’ numbers, by the contract’s names', () => {
  for (const field of ['catalogStatus', 'seasonCount', 'episodeCount', 'readyEpisodeCount', 'goneEpisodeCount', 'episodeBytes']) {
    assert.match(TITLES_Q, new RegExp(`\\b${field}\\b`), field);
  }
});

test('K.C34: titles.csv takes exactly the view and the filters shown, by the names katalog-manager knows', () => {
  // the names getTitlesCSV accepts: it refuses any other
  const known = ['view', 'search', 'genre', 'year', 'hasOriginal', 'missing', 'library', 'match', 'sort', 'descending'];
  const all = titlesFilterOf(at('q=a%26b&genre=Drama&year=2008&library=movies&match=not-matched&original=yes&file=gone'), 'movies');
  const url = new URL(titlesCsvUrl('/api/manage/', titlesVariables('movies', all, { sort: 'title', dir: 'asc' })), 'http://host.test');
  assert.equal(url.pathname, '/api/manage/titles.csv');
  assert.deepEqual([...url.searchParams.keys()], known);
  assert.equal(url.searchParams.get('view'), 'MOVIES');
  assert.equal(url.searchParams.get('search'), 'a&b');
  assert.equal(url.searchParams.get('match'), 'NOT_MATCHED');
  assert.equal(url.searchParams.get('missing'), 'true');
  assert.equal(url.searchParams.get('descending'), 'false');
  assert.equal(titlesCsvUrl('/api/manage', titlesVariables('series', NO_TITLES_FILTER, DEFAULT_SORT)), '/api/manage/titles.csv?view=SERIES&sort=ADDED&descending=true');
});

test('an older katalog-manager says it has no libraries, and nothing else reads as that', () => {
  assert.equal(noLibraries('Cannot query field "libraries" on type "Query".'), true);
  assert.equal(noLibraries('katalog-manager 502'), false);
});

test('a match reads matched, not matched or by hand, and a dash where a title has none', () => {
  assert.deepEqual(['MATCHED', 'NOT_MATCHED', 'BY_HAND', null, undefined, 'OTHER'].map(matchText), ['matched', 'not matched', 'by hand', '—', '—', 'unknown']);
});
