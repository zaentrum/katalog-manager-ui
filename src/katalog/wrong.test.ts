import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstWrong, hasFile, withoutPaths, wrongChoices, type WrongItem } from './wrong.ts';

const item = (fields: Partial<WrongItem> = {}): WrongItem => ({
  ...(fields.type === 'episode' ? { seasonNumber: 1, episodeNumber: 4 } : {}),
  type: 'movie',
  match: 'MATCHED',
  assets: [{ kind: 'primary' }],
  matchCheck: { answer: null },
  ...fields,
});

test('a movie has four answers, two without a file; a series two; an episode its series and its own', () => {
  assert.deepEqual(wrongChoices(item()), ['match', 'file', 'part', 'nothing']);
  assert.deepEqual(wrongChoices(item({ assets: [{ kind: 'packaged' }] })), ['match', 'file', 'part', 'nothing']);
  assert.deepEqual(wrongChoices(item({ assets: [] })), ['match', 'nothing']);
  assert.deepEqual(wrongChoices(item({ type: 'series', assets: [] })), ['match', 'nothing']);
  assert.deepEqual(wrongChoices(item({ type: 'episode' })), ['series', 'file', 'part', 'nothing']);
  assert.deepEqual(wrongChoices(item({ type: 'episode', assets: [] })), ['series', 'nothing']);
});

test('an episode without its season or its number has series and nothing, none chosen as it opens', () => {
  for (const fields of [{ episodeNumber: null }, { seasonNumber: null }]) {
    assert.deepEqual(wrongChoices(item({ type: 'episode', ...fields })), ['series', 'nothing']);
    assert.equal(firstWrong(item({ type: 'episode', ...fields })), null);
    // the last answer stands as for any episode; a part it can't be
    assert.equal(firstWrong(item({ type: 'episode', matchCheck: { answer: { answer: 'RIGHT' } }, ...fields })), 'nothing');
    assert.equal(firstWrong(item({ type: 'episode', matchCheck: { answer: { answer: 'PART' } }, ...fields })), null);
  }
  // a season 0 is a season
  assert.deepEqual(wrongChoices(item({ type: 'episode', seasonNumber: 0 })), ['series', 'file', 'part', 'nothing']);
});

test('a title without a match, or kept by hand, has no choice', () => {
  assert.deepEqual(wrongChoices(item({ match: 'NOT_MATCHED', matchCheck: null })), []);
  assert.deepEqual(wrongChoices(item({ match: 'BY_HAND' })), []);
  assert.equal(firstWrong(item({ match: 'BY_HAND' })), 'match');
});

test('the last answer stands as the dialog opens, else match; an episode has nothing chosen', () => {
  assert.equal(firstWrong(item()), 'match');
  assert.equal(firstWrong(item({ matchCheck: { answer: { answer: 'PART' } } })), 'part');
  assert.equal(firstWrong(item({ matchCheck: { answer: { answer: 'RIGHT' } } })), 'nothing');
  assert.equal(firstWrong(item({ type: 'series', assets: [] })), 'match');
  assert.equal(firstWrong(item({ type: 'episode' })), null);
  assert.equal(firstWrong(item({ type: 'episode', matchCheck: { answer: { answer: 'PART' } } })), 'part');
  // a part that lost its file has no part to say
  assert.equal(firstWrong(item({ assets: [], matchCheck: { answer: { answer: 'PART' } } })), 'match');
});

test('a file of several episodes is the file of each; an extra is none', () => {
  assert.equal(hasFile({ assets: [], coveredBy: { id: 'e1' } }), true);
  assert.equal(hasFile({ assets: [{ kind: 'trailer' }] }), false);
  assert.equal(hasFile({ assets: [{ kind: null }] }), true);
});

test('a server’s line that names a file or a folder is not shown', () => {
  assert.deepEqual(withoutPaths(['the catalog is busy', 'kept: movies/aa/x/original.mkv', 'C:\\media', 'one more']), ['the catalog is busy', 'one more']);
});
