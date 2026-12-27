import assert from 'node:assert/strict';
import { test } from 'node:test';
import { statusShown } from './catalogStatus.ts';
import { EPISODES_Q, openAtFirst, placeName, seasonKey, seasonsOf, type Episode } from './series.ts';
import { causeOf } from './cause.ts';
import { staleSince } from './words.ts';

const ep = (id: string, s: number | null, e: number | null, more: Partial<Episode> = {}): Episode => ({
  id,
  title: id,
  seasonNumber: s,
  episodeNumber: e,
  runtimeMin: 50,
  backdropUrl: null,
  catalogStatus: 'DONE',
  ready: true,
  fileGone: false,
  ...more,
});

test('K.C35: the numbered seasons in order, then the episodes without a season, the specials last; episodes by number, unnumbered last', () => {
  const seasons = seasonsOf([ep('sp', 0, 1), ep('x', null, null), ep('s2e1', 2, 1), ep('s1b', 1, null), ep('s10', 10, 1), ep('s1e2', 1, 2), ep('s1e1', 1, 1)]);
  assert.deepEqual(seasons.map((s) => [s.key, s.label]), [['1', 'season 1'], ['2', 'season 2'], ['10', 'season 10'], ['none', 'no season'], ['0', 'specials']]);
  assert.deepEqual(seasons[0].episodes.map((e) => e.id), ['s1e1', 's1e2', 's1b']);
  assert.equal(seasonKey(null), 'none');
  assert.equal(seasonKey(0), '0');
});

test('K.C35: a season says its episodes, those ready, those failed in part or whole, and those whose file is gone whatever their status', () => {
  const [s] = seasonsOf([
    ep('a', 1, 1),
    ep('b', 1, 2, { catalogStatus: 'FAILED', ready: false }),
    ep('c', 1, 3, { catalogStatus: 'PARTLY_FAILED' }),
    ep('d', 1, 4, { catalogStatus: 'FAILED', fileGone: true }),
    ep('e', 1, 5, { catalogStatus: 'FILE_GONE', fileGone: true, ready: false }),
    ep('f', 1, 6, { catalogStatus: 'RUNNING', ready: false }),
  ]);
  assert.deepEqual([s.episodes.length, s.ready, s.failed, s.gone], [6, 3, 3, 2]);
});

test('K.C35: one season is open at first: the named one, else the first with a fault, else the newest, else the first', () => {
  const plain = [ep('a', 1, 1), ep('b', 2, 1), ep('c', 3, 1), ep('n', null, 1), ep('s', 0, 1)];
  const open = (episodes: Episode[], named: string | null = null) => openAtFirst(seasonsOf(episodes), named);
  assert.equal(open(plain), '3');
  assert.equal(open(plain, '1'), '1');
  assert.equal(open(plain, '0'), '0');
  assert.equal(open(plain, 'none'), 'none');
  // a season the series hasn't: as without one
  assert.equal(open(plain, '9'), '3');
  assert.equal(open([...plain, ep('f', 2, 2, { catalogStatus: 'FAILED' }), ep('g', 3, 2, { catalogStatus: 'FAILED' })]), '2');
  assert.equal(open([...plain, ep('f', 2, 2, { catalogStatus: 'PARTLY_FAILED' })]), '2');
  assert.equal(open([...plain, ep('f', 0, 2, { fileGone: true })]), '0');
  // no numbered season: the first
  assert.equal(open([ep('n', null, 1), ep('s', 0, 1)]), 'none');
  assert.equal(open([ep('s', 0, 1)]), '0');
  assert.equal(open([]), null);
});

test('K.C35: a button before or after an episode is named by its place, none where it has no numbers', () => {
  assert.equal(placeName({ seasonNumber: 2, episodeNumber: 4 }), 'S02E04');
  assert.equal(placeName({ seasonNumber: 0, episodeNumber: 1 }), 'S00E01');
  assert.equal(placeName({ seasonNumber: null, episodeNumber: 4 }), null);
  assert.equal(placeName({ seasonNumber: 1, episodeNumber: null }), null);
});

test('K.C35: the episodes are asked 200 at a time, with their picture, length and status', () => {
  assert.match(EPISODES_Q, /limit: 200, offset: \$offset/);
  for (const field of ['runtimeMin', 'backdropUrl', 'catalogStatus', 'ready', 'fileGone']) assert.match(EPISODES_Q, new RegExp(`\\b${field}\\b`), field);
});

test('K.C34: a status is one word, a series’ file gone is “files gone”, and only what is to be seen to marks a poster', () => {
  const all = ['FAILED', 'PARTLY_FAILED', 'FILE_GONE', 'RUNNING', 'WAITING', 'DONE', 'NOT_APPLICABLE'];
  assert.deepEqual(
    all.map((s) => statusShown(s, 'movie')),
    [
      { state: 'warning', text: 'failed', mark: true },
      { state: 'warning', text: 'partly failed', mark: true },
      { state: 'error', text: 'file gone', mark: true },
      { state: 'information', text: 'running', mark: true },
      { state: 'information', text: 'waiting', mark: true },
      { state: 'success', text: 'done', mark: false },
      { state: 'neutral', text: 'not applicable', mark: false },
    ],
  );
  assert.equal(statusShown('FILE_GONE', 'series').text, 'files gone');
  for (const none of [null, undefined, 'SOMETHING']) assert.deepEqual(statusShown(none, 'movie'), { state: 'neutral', text: 'unknown', mark: false });
});

test('a view says why it couldn’t load by the cause, with the status under details', () => {
  assert.deepEqual(causeOf('katalog-manager 502'), { sentence: 'The server ran into a problem.', details: 'HTTP 502 Bad Gateway', allowed: true });
  assert.equal(causeOf('katalog-manager 503').details, 'HTTP 503 Service Unavailable');
  assert.equal(causeOf('katalog-manager 429').sentence, 'The server is busy.');
  assert.equal(causeOf('Failed to fetch').sentence, 'Can’t reach the server.');
  // an older katalog-manager, without the three views
  assert.equal(causeOf('Unknown type "TitleView".; Unknown argument "view" on field "Query.titles".').sentence, 'The server didn’t accept the request. Check for an app update.');
  assert.equal(causeOf('katalog-manager 403').allowed, false);
  assert.equal(staleSince(5), 'Couldn’t refresh the list; it shows what was loaded 5 minutes ago.');
  assert.equal(staleSince(1), 'Couldn’t refresh the list; it shows what was loaded 1 minute ago.');
  assert.equal(staleSince(0), 'Couldn’t refresh the list; it shows what was loaded just now.');
});
