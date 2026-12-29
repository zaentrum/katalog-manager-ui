import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NO_TITLES_FILTER, VIEWS, titlesFilterOf, titlesParamsOf, titlesSortOf } from '../lib/apps.ts';
import { missingCsvUrl, missingHref, missingOf, missingParamsOf, missingVariables, unknownHref } from './missing.ts';
import { episodeListText, openAtFirst, rowsOf, seasonFacts, seasonsOf, type AbsentEpisode, type Episode } from './series.ts';
import { fmtDay } from './status.ts';
import { SERIES_TITLES_Q, TITLES_Q, noGaps, titlesCsvUrl, titlesVariables, withoutGaps, wordsClass } from './titles.ts';

// K.C41: the missing episodes, what the console makes of katalog-manager's
// answers.

const ep = (id: string, s: number | null, e: number | null, more: Partial<Episode> = {}): Episode => ({
  id, title: id, seasonNumber: s, episodeNumber: e, runtimeMin: 50, backdropUrl: null, catalogStatus: 'DONE', ready: true, fileGone: false, ...more,
});
const gone = (s: number, e: number, aired = true): AbsentEpisode => ({ seasonNumber: s, episodeNumber: e, title: `lacks ${e}`, airDate: aired ? '2019-02-24' : null, aired });

test('K.C41: missing is the view after series, with its own address and icon', () => {
  const catalog = VIEWS.filter((v) => v.app === 'catalog').map((v) => v.name);
  assert.deepEqual(catalog, ['movies', 'series', 'missing', 'collections', 'other']);
  const view = VIEWS.find((v) => v.key === 'missing')!;
  assert.deepEqual([view.path, view.icon, view.group], ['missing', 'circle-dashed', 'work']);
});

test('K.C41: the series’ filter missing and its sort stand in the address, and no other view has them', () => {
  const params = new URLSearchParams('gaps=unknown&sort=gaps');
  assert.equal(titlesFilterOf(params, 'series').gaps, 'unknown');
  assert.deepEqual(titlesSortOf(params, 'series'), { sort: 'gaps', dir: 'desc' });
  assert.equal(titlesParamsOf(titlesFilterOf(params, 'series'), titlesSortOf(params, 'series')).toString(), 'gaps=unknown&sort=gaps');
  assert.equal(titlesFilterOf(params, 'movies').gaps, '');
  assert.equal(titlesSortOf(params, 'movies').sort, 'added');
  assert.equal(titlesFilterOf(new URLSearchParams('gaps=every'), 'series').gaps, '', 'a value the filter doesn’t have is all');
});

test('K.C41: titles is asked for the filter and the sort by their names, and without the filter as before', () => {
  const sort = { sort: 'gaps', dir: 'desc' } as const;
  for (const [value, asked] of [['some', 'SOME'], ['none', 'NONE'], ['unknown', 'UNKNOWN']]) {
    assert.equal(titlesVariables('series', { ...NO_TITLES_FILTER, gaps: value }, sort).gaps, asked);
  }
  const vars = titlesVariables('series', NO_TITLES_FILTER, sort);
  assert.equal(vars.sort, 'GAPS');
  assert.ok(!('gaps' in vars), 'an unset filter is not asked');
  assert.ok(!('gaps' in titlesVariables('movies', NO_TITLES_FILTER, { sort: 'added', dir: 'desc' })));
  assert.deepEqual(withoutGaps({ ...vars, gaps: 'SOME', descending: false }), { ...vars, sort: 'ADDED', descending: true });
  assert.equal(withoutGaps({ ...vars, sort: 'TITLE', descending: false }).sort, 'TITLE');
  // the query of the lists declares every variable asked; the other none of them
  const asked = titlesVariables('series', { ...NO_TITLES_FILTER, gaps: 'some' }, sort);
  for (const name of Object.keys(asked)) assert.match(SERIES_TITLES_Q, new RegExp(`\\$${name}\\b`), name);
  assert.match(SERIES_TITLES_Q, /\bgapCount\b/);
  assert.doesNotMatch(TITLES_Q, /gaps|gapCount/);
  assert.match(titlesCsvUrl('/api/manage', asked), /[?&]gaps=SOME&/);
});

test('K.C41: a katalog-manager without the episode lists is told by its refusals, another refusal is none', () => {
  for (const refusal of [
    'Cannot query field "gapCount" on type "Item".',
    'Cannot query field "episodeList" on type "Item".',
    'Cannot query field "episodeGaps" on type "Query".',
    'Unknown argument "gaps" on field "Query.titles".',
    'Unknown type "GapsFilter".',
  ]) assert.ok(noGaps(refusal), refusal);
  for (const other of ['Cannot query field "catalogStatus" on type "Item".', 'Unknown type "TitleView".', 'no answer: failed to fetch', null]) assert.ok(!noGaps(other), String(other));
});

test('K.C41: a season only the list has stands among the seasons, and each season’s rows stand by number', () => {
  const seasons = seasonsOf([ep('a', 1, 1), ep('c', 1, 3), ep('x', null, null), ep('sp', 0, 1), ep('n', 3, null)], [gone(1, 2), gone(2, 1), gone(3, 2), gone(1, 3)]);
  assert.deepEqual(seasons.map((s) => s.key), ['1', '2', '3', 'none', '0']);
  assert.deepEqual(rowsOf(seasons[0]).map((r) => r.episode?.id ?? `lacks ${r.absent!.episodeNumber}`), ['a', 'lacks 2', 'c'], 'one that has arrived stands once, as there');
  assert.deepEqual(rowsOf(seasons[2]).map((r) => r.episode?.id ?? `lacks ${r.absent!.episodeNumber}`), ['lacks 2', 'n'], 'one without a number last');
});

test('K.C41: a season says “8 of 10” where it lacks some, one not aired in neither number, and “0 of 8” or “not aired” with nothing of it', () => {
  const there = [1, 2, 3].map((n) => ep(`e${n}`, 1, n, { ready: n > 1 }));
  const [one] = seasonsOf(there, [gone(1, 4), gone(1, 5), gone(1, 6, false)]);
  assert.deepEqual(seasonFacts(one), [['episodes', '3 of 5'], ['ready', '2'], ['failed', '0'], ['files gone', '0']]);
  const [later] = seasonsOf(there, [gone(1, 4, false)]);
  assert.deepEqual(seasonFacts(later)[0], ['episodes', '3'], 'a season that lacks none');
  const [aired, unaired] = seasonsOf([], [gone(1, 1), gone(1, 2), gone(1, 3, false), gone(2, 1, false)]);
  assert.deepEqual(seasonFacts(aired), [['episodes', '0 of 2']]);
  assert.deepEqual(seasonFacts(unaired), [['episodes', 'not aired']]);
});

test('K.C41: “N of M” counts each number once, as the server does; a season that lacks none counts its items', () => {
  const twice = [ep('a', 1, 1), ep('b', 1, 2), ep('b2', 1, 2)];
  const [lacking] = seasonsOf(twice, [gone(1, 3), gone(1, 3)]);
  assert.deepEqual(seasonFacts(lacking)[0], ['episodes', '2 of 3']);
  const [whole] = seasonsOf(twice);
  assert.deepEqual(seasonFacts(whole)[0], ['episodes', '3']);
});

test('K.C41: the newest season open at first is the highest with an episode there; a named one opens, there or not', () => {
  const seasons = seasonsOf([ep('a', 1, 1), ep('b', 3, 1)], [gone(2, 1), gone(4, 1, false)]);
  assert.equal(openAtFirst(seasons, null), '3');
  assert.equal(openAtFirst(seasons, '2'), '2');
  assert.equal(openAtFirst(seasons, '4'), '4');
  assert.equal(openAtFirst(seasonsOf([], [gone(1, 1), gone(2, 1)]), null), '1', 'nothing there: the first of the list');
});

test('K.C41: the fact episode list is the day the list was read, or why there is no number', () => {
  const of = (state: string) => episodeListText({ state, readAt: '2026-12-27T12:00:00Z' });
  assert.deepEqual(['READ', 'NOT_MATCHED', 'MATCHED_TWICE', 'NOT_READ', 'NO_LIST', 'NUMBERS_DIFFER', 'SOMETHING'].map(of), [
    '27 Dec 2026', 'not matched', 'matched twice', 'not read', 'no list', 'numbers differ', 'unknown',
  ]);
  assert.equal(fmtDay('2019-02-24'), '24 Feb 2019', 'a calendar day is the day it names');
  assert.equal(fmtDay(null), '—');
  assert.equal(fmtDay('soon'), 'soon');
});

test('K.C41: the view missing’s address holds the search, the library and the sort, each default left out', () => {
  assert.deepEqual(missingOf(new URLSearchParams('')), { search: '', library: '', sort: 'aired', dir: 'desc' });
  assert.deepEqual(missingOf(new URLSearchParams('sort=series&q=weir&library=shows')), { search: 'weir', library: 'shows', sort: 'series', dir: 'asc' });
  assert.equal(missingOf(new URLSearchParams('sort=size&dir=up')).sort, 'aired');
  assert.equal(missingOf(new URLSearchParams('q=we%00ir')).search, 'weir', 'without the NUL, which the server refuses');
  assert.equal(missingParamsOf({ search: '', library: '', sort: 'aired', dir: 'desc' }).toString(), '');
  assert.equal(missingParamsOf({ search: 'weir', library: 'shows', sort: 'series', dir: 'desc' }).toString(), 'q=weir&library=shows&sort=series&dir=desc');
  assert.deepEqual(missingVariables({ search: '  ', library: '', sort: 'series', dir: 'asc' }), { search: null, library: null, sort: 'SERIES', descending: false });
  assert.equal(
    missingCsvUrl('/api/manage/', missingVariables({ search: 'weir', library: '', sort: 'aired', dir: 'desc' })),
    '/api/manage/gaps.csv?search=weir&sort=AIRED&descending=true',
  );
});

test('K.C41: a row leads to its series with the season open, series unknown to the view series with the filter on unknown', () => {
  assert.equal(missingHref({ series: { id: 's 1', title: 't' }, seasonNumber: 3, episodeNumber: 6, title: null, airDate: '2026-12-27' }), '/item/s 1?season=3');
  assert.equal(unknownHref(''), '/series?gaps=unknown');
  assert.equal(unknownHref('shows'), '/series?library=shows&gaps=unknown');
});

test('K.C41: a title breaks between its words, and inside one only where it is too long for a cell', () => {
  assert.equal(wordsClass('The Ressel Line'), 'kat__words');
  assert.equal(wordsClass('Unbroken'.padEnd(52, 'x')), 'kat__break');
});
