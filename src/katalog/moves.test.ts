import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NO_MOVES_FILTER,
  STATE_FILTERS,
  canEnd,
  movable,
  moveStateOf,
  movesFilterOf,
  movesParamsOf,
  movesVariables,
  movingOf,
  noMoves,
  stateWordOf,
  type MoveState,
} from './moves.ts';
import { changesOf, finishedText, formOf, passingText, targetsOf, type Passing, type Storage } from './storages.ts';

test('the states of the filter, in their words', () => {
  assert.deepEqual(STATE_FILTERS.map(stateWordOf), ['copying', 'checking', 'waiting', 'moved', 'stays', 'to go']);
});

test('a state that stays is a warning, moved a success, to go and waiting neither', () => {
  const tones = (['COPYING', 'CHECKING', 'WAITING', 'MOVED', 'STAYS', 'TO_GO'] as MoveState[]).map((s) => moveStateOf(s).state);
  assert.deepEqual(tones, ['information', 'information', 'neutral', 'success', 'warning', 'neutral']);
});

test('end move until the switch: not for a moved title, one still to go, or one that stays as ended', () => {
  for (const state of ['WAITING', 'COPYING', 'CHECKING'] as const) assert.equal(canEnd({ state, reason: null }), true, state);
  for (const reason of ['DAMAGED', 'FILE_GONE', 'NOT_A_FILE', 'FAILED']) assert.equal(canEnd({ state: 'STAYS', reason }), true, reason);
  assert.equal(canEnd({ state: 'STAYS', reason: 'ENDED' }), false);
  assert.equal(canEnd({ state: 'MOVED', reason: null }), false);
  assert.equal(canEnd({ state: 'TO_GO', reason: null }), false);
});

test('the address holds the filters; a storage there is none of, or an unknown state, is all', () => {
  const names = ['media', 'fast'];
  const of = (q: string) => movesFilterOf(new URLSearchParams(q), names);
  assert.deepEqual(of('storage=fast&state=to-go'), { storage: 'fast', state: 'to-go' });
  assert.deepEqual(of('storage=gone&state=TO_GO'), NO_MOVES_FILTER);
  assert.deepEqual(of(''), NO_MOVES_FILTER);
  assert.equal(movesParamsOf({ storage: 'fast', state: 'stays' }).toString(), 'storage=fast&state=stays');
  assert.equal(movesParamsOf(NO_MOVES_FILTER).toString(), '');
  assert.deepEqual(movesVariables({ storage: 'fast', state: 'to-go' }), { storage: 'fast', state: 'TO_GO' });
  assert.deepEqual(movesVariables(NO_MOVES_FILTER), { storage: null, state: null });
});

test('a title moves to what is copied or checked before what waits; to nothing where none does', () => {
  const rows = (to?: string) => ({ rows: to ? [{ to }] : [] });
  assert.deepEqual(movingOf({ copying: rows('large'), checking: rows('media'), waiting: rows('fast') }), { to: 'large' });
  assert.deepEqual(movingOf({ copying: rows(), checking: rows('media'), waiting: rows('fast') }), { to: 'media' });
  assert.deepEqual(movingOf({ copying: rows(), checking: rows(), waiting: rows('fast') }), { to: 'fast' });
  assert.equal(movingOf({ copying: rows(), checking: rows(), waiting: rows() }), null);
  assert.equal(movingOf(null), null);
});

test('a katalog-manager without moves is told by its refusal, nothing else is', () => {
  for (const said of [
    'Cannot query field "finishedTo" on type "Storage".; Cannot query field "toGo" on type "Storage".',
    'Cannot query field "storageMoves" on type "Query".',
    'Unknown type "StorageMoveState".; Cannot query field "storageMoves" on type "Query".',
  ]) assert.equal(noMoves(said), true, said);
  assert.equal(noMoves('Cannot query field "storages" on type "Query".'), false);
  assert.equal(noMoves('the moves could not be read: connection refused'), false);
  assert.equal(noMoves(null), false);
});

test('a movie, an episode and a series move', () => {
  assert.deepEqual(['movie', 'episode', 'series', 'track', 'album', null].map(movable), [true, true, true, false, false, false]);
});

test('finished titles: stay or a storage’s name; to go and not moved are a dash where they stay', () => {
  assert.equal(finishedText({ finishedTo: 'stay' }), 'stay');
  assert.equal(finishedText({ finishedTo: 'media' }), 'media');
  assert.equal(finishedText({ finishedTo: null }), '—');
  assert.equal(passingText('stay', 0), '—');
  assert.equal(passingText('media', 0), '0');
  assert.equal(passingText('media', 1200), '1,200');
  assert.equal(passingText(null, null), '—');
});

test('finished titles can go to a storage whose own stay, and nowhere while another passes to this one', () => {
  const p = (name: string, finishedTo: string): Passing => ({ name, finishedTo, toGo: null, notMoved: null });
  const all = [p('media', 'stay'), p('fast', 'media'), p('large', 'stay')];
  assert.deepEqual(targetsOf('fast', all), ['media', 'large']);
  assert.deepEqual(targetsOf('large', all), ['media']);
  // fast passes its own on to media
  assert.deepEqual(targetsOf('media', all), []);
});

const storage = (more: Partial<Storage> = {}): Storage => ({
  name: 'fast', newTitles: false, leaveFree: 5, whenFull: 'wait', state: 'CONNECTED', since: null,
  sizeBytes: 2e12, freeBytes: 1e12, promisedBytes: 0, movies: 0, episodes: 0, titles: 0, ...more,
});

test('a save sends finished titles only where they changed, and nothing of them where the catalog says none', () => {
  const was = storage({ finishedTo: 'stay' });
  assert.equal(changesOf(was, formOf(was)), null);
  assert.deepEqual(changesOf(was, { ...formOf(was), finishedTo: 'media' }), { name: 'fast', finishedTo: 'media' });
  assert.deepEqual(changesOf(storage({ finishedTo: 'media' }), { ...formOf(storage({ finishedTo: 'media' })), finishedTo: 'stay' }), { name: 'fast', finishedTo: 'stay' });
  assert.equal('finishedTo' in formOf(storage()), false);
  assert.deepEqual(changesOf(storage(), { ...formOf(storage()), leaveFree: '6' }), { name: 'fast', leaveFree: 6 });
});
