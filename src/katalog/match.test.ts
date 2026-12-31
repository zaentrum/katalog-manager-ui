import assert from 'node:assert/strict';
import { test } from 'node:test';
import { described, formOf } from './fields.ts';
import {
  askCounted,
  fileMinutes,
  firstChoice,
  frameUrl,
  isYear,
  lengthFits,
  matchId,
  matchQuery,
  matchable,
  noMatching,
  noViewers,
  refusalOf,
  searchOf,
  titled,
  type Candidate,
  type MatchItem,
} from './match.ts';

const item = (fields: Partial<MatchItem> = {}): MatchItem => ({
  id: 'm1', type: 'movie', title: 'Harbour Lights', year: 2014, episodeCount: null, posterUrl: '/p', backdropUrl: '/b', match: 'MATCHED',
  artwork: [], externalIds: [{ source: 'tmdb', externalId: '990417' }], assets: [], matchCheck: null, ...fields,
});
const refused = (code: string) => Object.assign(new Error(code), { errors: [{ extensions: { code } }] });

test('a movie and a series are matched by hand, an episode through its series, nothing else', () => {
  assert.equal(matchable('movie', false), true);
  assert.equal(matchable('series', false), true);
  assert.equal(matchable('episode', true), true);
  assert.equal(matchable('episode', false), false);
  for (const type of ['season', 'album', 'track']) assert.equal(matchable(type, false), false, type);
});

test('a title is named with its year, without one where none is known', () => {
  assert.equal(titled('Big Buck Bunny', 2008), 'Big Buck Bunny (2008)');
  assert.equal(titled('Signal Hill', null), 'Signal Hill');
});

test('the title’s match has an id only while the title is matched', () => {
  assert.equal(matchId(item()), 990417);
  assert.equal(matchId(item({ match: 'BY_HAND' })), null);
  assert.equal(matchId(item({ match: 'NOT_MATCHED' })), null);
  assert.equal(matchId(item({ externalIds: [{ source: 'imdb', externalId: 'tt1' }] })), null);
  assert.equal(matchId(item({ externalIds: [{ source: 'tmdb', externalId: '0' }] })), null);
});

const check = (fileLength: number | null) => ({ seen: 's', signs: [], nameDiffers: false, fileMinutes: fileLength, matchMinutes: null, searchedYear: null, answer: null });

test('the file’s length: what the catalog says of a matched movie, else its one original’s, else its one package’s, never a sum', () => {
  const asset = (kind: string | null, minutes: number) => ({ kind, durationMs: minutes * 60_000 });
  // the catalog's word, though it says none
  assert.equal(fileMinutes(item({ matchCheck: check(94), assets: [asset('primary', 12)] })), 94);
  assert.equal(fileMinutes(item({ matchCheck: check(null), assets: [asset('primary', 12)] })), null);
  assert.equal(fileMinutes(item({ assets: [asset(null, 88), asset('packaged', 87)] })), 88);
  assert.equal(fileMinutes(item({ assets: [asset('primary', 40), asset('primary', 48)] })), null);
  assert.equal(fileMinutes(item({ assets: [asset('packaged', 87), asset('original', 12), asset('trailer', 2)] })), 87);
  assert.equal(fileMinutes(item({ assets: [{ kind: 'primary', durationMs: null }] })), null);
  // an episode's check has no length: its file's
  assert.equal(fileMinutes(item({ type: 'episode', matchCheck: check(null), assets: [asset('primary', 48)] })), 48);
  // half a minute and more is the next minute
  assert.equal(fileMinutes(item({ assets: [{ kind: 'primary', durationMs: 47 * 60_000 + 30_000 }] })), 48);
  assert.equal(fileMinutes(item({ assets: [{ kind: 'primary', durationMs: 47 * 60_000 + 29_000 }] })), 47);
});

test('the file’s frame is shown where the title still has it, from the picture that holds it', () => {
  assert.equal(frameUrl(item({ artwork: [{ kind: 'poster', url: 'extracted:keyframe' }] })), '/p');
  assert.equal(frameUrl(item({ artwork: [{ kind: 'poster', url: 'https://x/y.jpg' }, { kind: 'backdrop', url: 'extracted:keyframe' }] })), '/b');
  assert.equal(frameUrl(item({ artwork: [{ kind: 'poster', url: 'https://x/y.jpg' }] })), null);
  assert.equal(frameUrl(item({ artwork: [{ kind: 'logo', url: 'extracted:keyframe' }] })), null);
});

test('a match’s length is near the file’s within five minutes or a tenth of the file’s', () => {
  assert.equal(lengthFits(96, 94), true);
  assert.equal(lengthFits(99, 94), true);
  // six minutes is still within a tenth of 94, ten are not
  assert.equal(lengthFits(100, 94), true);
  assert.equal(lengthFits(104, 94), false);
  // and five minutes are near a short file though more than a tenth of it
  assert.equal(lengthFits(35, 30), true);
  assert.equal(lengthFits(36, 30), false);
  assert.equal(lengthFits(89, 94), true);
  assert.equal(lengthFits(132, 120), true);
  assert.equal(lengthFits(133, 120), false);
  assert.equal(lengthFits(null, 94), false);
  assert.equal(lengthFits(96, null), false);
});

test('the match chosen as a list comes is its first that the title has not', () => {
  const rows = [{ tmdbId: 1 }, { tmdbId: 2 }] as Candidate[];
  assert.equal(firstChoice(rows, null), 1);
  assert.equal(firstChoice(rows, 1), 2);
  assert.equal(firstChoice(rows.slice(0, 1), 1), null);
  assert.equal(firstChoice([], null), null);
});

test('a search sends what is typed, and nothing for a field left empty', () => {
  assert.deepEqual(searchOf('  Night Line ', ''), { title: 'Night Line', year: null });
  assert.deepEqual(searchOf(' ', ' 1998 '), { title: null, year: 1998 });
  assert.equal(isYear(''), true);
  assert.equal(isYear('1998'), true);
  assert.equal(isYear('19980'), false);
  assert.equal(isYear('98a'), false);
});

test('the refusals with words and a button of their own; any other is said as the console says it', () => {
  assert.deepEqual(refusalOf(refused('MATCH_CHANGED')), { text: 'match changed', action: 'reload', state: 'warning' });
  assert.deepEqual(refusalOf(refused('NO_KEY')), { text: 'key not set', action: 'settings', state: 'warning' });
  assert.deepEqual(refusalOf(refused('ENRICHMENT_UNAVAILABLE')), { text: 'not matched', action: 'retry', state: 'error' });
  for (const code of ['CATALOG_BUSY', 'NOT_FOUND', 'MOVIE_OR_SERIES_ONLY', 'ADMIN_ONLY', 'SAME_MATCH']) assert.equal(refusalOf(refused(code)), null, code);
  assert.equal(refusalOf(new Error('no answer: x')), null);
});

test('a katalog-manager without matching by hand, and one that counts no viewers, are told by their refusals', () => {
  assert.equal(noMatching('Cannot query field "matchCheck" on type "Item".'), true);
  assert.equal(noMatching('Cannot query field "match" on type "Item".'), true);
  assert.equal(noMatching('Cannot query field "seen" on type "MatchCheck".'), true);
  assert.equal(noMatching('Cannot query field "viewers" on type "MatchCheck".'), false);
  assert.equal(noMatching('no answer: failed to fetch'), false);
  assert.equal(noMatching(null), false);
  assert.equal(noViewers('Cannot query field "viewers" on type "MatchCheck".'), true);
  assert.equal(noViewers('Cannot query field "seen" on type "MatchCheck".'), false);
});

test('two reads under way where the catalog counts no viewers: each asks again without, neither fails', async () => {
  const counted = { current: true };
  const asked: boolean[] = [];
  const read = () =>
    askCounted(counted, async (viewers) => {
      asked.push(viewers);
      await new Promise((r) => setTimeout(r, 5));
      if (viewers) throw new Error('Cannot query field "viewers" on type "MatchCheck".');
      return 'read';
    });
  assert.deepEqual(await Promise.all([read(), read()]), ['read', 'read']);
  assert.deepEqual(asked, [true, true, false, false]);
  // what was found is kept: the next asks without at once
  assert.equal(await read(), 'read');
  assert.equal(asked.at(-1), false);
  // any other failure is thrown as it came, and not asked again
  const other = { current: true };
  await assert.rejects(askCounted(other, async () => Promise.reject(new Error('the database is busy'))), /busy/);
  assert.equal(other.current, true);
});

test('the title is read for the dialog with what it saw, and no name of a file', () => {
  const q = matchQuery(true);
  assert.match(q, /matchCheck \{ seen /);
  assert.match(q, / viewers \}/);
  assert.doesNotMatch(matchQuery(false), /viewers/);
  assert.doesNotMatch(q, /path|fileName|searchedName|sourcePath/i);
});

test('a description by hand writes every field that holds a value, and the ones emptied', () => {
  const was = formOf({ title: 'Signal Hill', year: 2011, tagline: 'Up there.', description: null, genres: [{ name: 'drama' }], tags: [] });
  assert.deepEqual(described(was, was), { title: 'Signal Hill', year: 2011, tagline: 'Up there.', genres: ['drama'] });
  assert.deepEqual(described(was, { ...was, tagline: '', description: 'A hill.' }), {
    title: 'Signal Hill', year: 2011, tagline: null, description: 'A hill.', genres: ['drama'],
  });
});
