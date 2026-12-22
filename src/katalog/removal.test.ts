import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeOf } from '../lib/errors.ts';
import type { DeleteResult } from './deletion.ts';
import { DialogSend, SEND_LIMIT_MS, SendGates, failedAs, type Sink } from './outcome.ts';
import {
  changedSince,
  chosen,
  deleteLabel,
  deleteMutation,
  keptCount,
  notPreviewedHere,
  notSent,
  onlyCopyStatus,
  regenerable,
  removalFacts,
  removedOf,
  resultFacts,
  type RemovalPreview,
} from './removal.ts';

const preview: RemovalPreview = {
  items: 11, seasons: 2, episodes: 8, files: 5, packages: 8,
  onlyCopies: ['A Show · S01E01 · One', 'A Show · S01E02 · Two'], unlinked: [], kept: [], refused: null,
};
const none = { files: false, packages: false };
const both = { files: true, packages: true };
const facts = (...args: Parameters<typeof removalFacts>) => removalFacts(...args).map((f) => [f.name, f.value]);

test('what goes and what stays follows the two boxes, each a name and its value', () => {
  assert.deepEqual(facts('series', preview, none), [
    ['seasons', '2'], ['episodes', '8'], ['media files', 'kept'], ['packages', 'kept'], ['undo', 'none'],
  ]);
  assert.deepEqual(facts('series', preview, both), [
    ['seasons', '2'], ['episodes', '8'], ['media files', '5'], ['packages', '8'], ['gone for good', preview.onlyCopies], ['undo', 'none'],
  ]);
  // the files alone: the packages and the only copies stay
  assert.deepEqual(facts('season', { ...preview, unlinked: ['Part Two'] }, { files: true, packages: false }), [
    ['episodes', '8'], ['media files', '5'], ['packages', 'kept'], ['left without a file', ['Part Two']], ['undo', 'none'],
  ]);
  // a title of its own has no episodes to count, and none of a kind is 0, ticked or not
  const single = { ...preview, seasons: 0, episodes: 1, files: 0, packages: 1, onlyCopies: ['A Film (1991)'] };
  for (const type of ['movie', 'episode']) {
    assert.deepEqual(facts(type, single, none), [['media files', '0'], ['packages', 'kept'], ['undo', 'none']], type);
  }
});

test('a scan re-imports only what is known to stay: originals there and no title with its package alone', () => {
  const next = (p: RemovalPreview | null, asked = none) => facts('series', p, asked).some(([name]) => name === 'next scan');
  const whole = { ...preview, onlyCopies: [] };
  assert.equal(next(whole), true);
  assert.equal(next(preview), false, 'a title has its package alone');
  assert.equal(next(whole, both), false, 'the originals go');
  assert.equal(next({ ...whole, files: 0 }), false);
  assert.equal(next(null), false, 'no preview');
});

test('a refused preview says no zero: what it did not count is left out', () => {
  // a tree the server will not take: it counted nothing
  const nothing = { ...preview, items: 0, seasons: 0, episodes: 0, files: 0, packages: 0, onlyCopies: [], refused: 'nothing was removed' };
  assert.deepEqual(facts('series', nothing, none), [['undo', 'none']]);
  assert.deepEqual(facts('series', nothing, both, 8), [['undo', 'none']]);
  // a folder that is not there: its files are not counted, the rest is
  assert.deepEqual(facts('series', { ...preview, files: 0, onlyCopies: [], refused: 'a folder is missing' }, none), [
    ['seasons', '2'], ['episodes', '8'], ['packages', 'kept'], ['undo', 'none'],
  ]);
});

test('what goes changed since it was shown: the episodes, the files, the packages or the only copies', () => {
  assert.equal(changedSince(preview, { ...preview, onlyCopies: [...preview.onlyCopies].reverse(), items: 12, kept: ['x'] }), false);
  for (const other of [{ episodes: 9 }, { files: 4 }, { packages: 9 }, { onlyCopies: [preview.onlyCopies[0], 'A Show · S01E03 · Three'] }]) {
    assert.equal(changedSince(preview, { ...preview, ...other }), true, Object.keys(other)[0]);
  }
  const problem = failedAs('couldn’t delete the title', notSent());
  assert.equal(problem.text, 'what goes: changed');
  assert.equal(problem.facts, undefined, 'the dialog’s own: no server words to show');
});

test('the episodes shown before a refused send stand beside the new number, where it changed', () => {
  assert.deepEqual(facts('series', preview, none, 7).slice(1, 3), [['episodes', '8'], ['episodes before', '7']]);
  assert.ok(!facts('series', preview, none, 8).some(([name]) => name === 'episodes before'));
});

test('without a preview the dialog says only what needs none, and takes nothing from disk', () => {
  assert.deepEqual(facts('series', null, none), [['media files', 'kept'], ['packages', 'kept'], ['undo', 'none']]);
  for (const p of [{ state: 'loading' }, { state: 'old', error: 'x' }, { state: 'failed', error: 'x' }] as const) {
    assert.deepEqual(chosen(both, p), none, p.state);
  }
  assert.deepEqual(chosen(both, { state: 'ready', preview }), both);
});

test('the packages box says only copy, with the number of titles in a series or a season', () => {
  assert.equal(onlyCopyStatus('series', preview), 'only copy: 2 titles');
  assert.equal(onlyCopyStatus('season', { ...preview, onlyCopies: ['one'] }), 'only copy: 1 title');
  assert.equal(onlyCopyStatus('movie', { ...preview, onlyCopies: ['one'] }), 'only copy');
  assert.equal(onlyCopyStatus('series', { ...preview, onlyCopies: [] }), null);
});

test('regenerable is said only of packages that have their originals, which stay', () => {
  const whole = { ...preview, onlyCopies: [] };
  assert.equal(regenerable(whole, none), true);
  assert.equal(regenerable(whole, { files: false, packages: true }), true);
  assert.equal(regenerable(preview, none), false, 'a package is an only copy');
  assert.equal(regenerable(whole, both), false, 'the originals go too');
  assert.equal(regenerable({ ...whole, packages: 0 }, none), false);
});

test('the button names what is deleted: a series and a season with their episodes, and files where ticked', () => {
  assert.equal(deleteLabel('series', none), 'delete series + episodes');
  assert.equal(deleteLabel('season', none), 'delete season + episodes');
  assert.equal(deleteLabel('season', { files: false, packages: true }), 'delete season + episodes + files');
  assert.equal(deleteLabel('movie', none), 'delete');
  assert.equal(deleteLabel('movie', { files: true, packages: false }), 'delete + files');
});

test('the delete names the number of episodes shown; without a preview it asks for nothing an older server lacks', () => {
  assert.match(deleteMutation(true), /expectedEpisodes:\$n/);
  assert.match(deleteMutation(true), /onlyCopies/);
  assert.doesNotMatch(deleteMutation(false), /expectedEpisodes|onlyCopies|\$n/);
  assert.equal(notPreviewedHere('Cannot query field "removalPreview" on type "Query".'), true);
  assert.equal(notPreviewedHere('katalog-manager 502'), false);
});

test('what stays on disk counts the lines and those the last one sums up', () => {
  assert.equal(keptCount([]), 0);
  assert.equal(keptCount(['media: a stays']), 1);
  assert.equal(keptCount(['a', 'b', 'c', 'd', 'e', 'and 3 more']), 8);
});

test('a stopped removal says how much it had removed, from the server’s words, else nothing', () => {
  assert.equal(removedOf('4 of 6 items were removed; stopped at Three (e3): media: denied; remove it again to finish'), '4 of 6');
  assert.equal(removedOf('at least 1200 of 2000 items were removed; stopped at x'), '1,200 of 2,000');
  assert.equal(removedOf('something else'), null);
});

test('a removal done in part says what went, the only copies by title', () => {
  const r: DeleteResult = { deleted: true, itemsRemoved: 11, filesRemoved: 4, packagesRemoved: 8, errors: ['kept'], onlyCopies: ['One'] };
  assert.deepEqual(resultFacts(both, r), [
    { name: 'items removed', value: '11' },
    { name: 'media files removed', value: '4' },
    { name: 'packages removed', value: '8' },
    { name: 'only copies removed', value: ['One'] },
  ]);
  assert.deepEqual(resultFacts(none, { ...r, onlyCopies: [] }), [{ name: 'items removed', value: '11' }]);
});

const refusal = (code: string, message: string) => Object.assign(new Error(message), { errors: [{ message, extensions: { code } }] });

test('a refusal is read by its code: a busy catalog and changed episodes said outright, a stopped removal as unfinished', () => {
  assert.equal(codeOf(refusal('ITEM_BUSY', 'x')), 'ITEM_BUSY');
  assert.equal(codeOf(new Error('katalog-manager 502')), null);
  const busy = failedAs('couldn’t delete the title', refusal('CATALOG_BUSY', 'The catalog is busy. Nothing was changed. Try again.'));
  assert.equal(busy.text, 'catalog busy');
  assert.deepEqual(busy.facts, [{ name: 'details', value: 'The catalog is busy. Nothing was changed. Try again.' }]);
  const changed = failedAs('couldn’t delete the title', refusal('EPISODES_CHANGED', 'nothing was removed: 9 now'));
  assert.equal(changed.text, 'episodes changed');
  assert.deepEqual(changed.facts, [{ name: 'details', value: 'nothing was removed: 9 now' }]);
  const stopped = failedAs('couldn’t delete the title', refusal('REMOVAL_UNFINISHED', '2 of 6 items were removed; stopped at x'), [{ name: 'title', value: 'A Show' }]);
  assert.equal(stopped.text, 'removal unfinished');
  assert.deepEqual(stopped.facts, [
    { name: 'removed', value: '2 of 6' },
    { name: 'details', value: '2 of 6 items were removed; stopped at x' },
    { name: 'title', value: 'A Show' },
  ]);
});

// a delete that answers after the limit: done, or failed; its dialog open or
// left, the admin still on the title's page (here) or elsewhere
async function late(t: import('node:test').TestContext, end: { errors: string[] } | { failure: Error }, { open = true, here = true } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const box = new DialogSend(open, 'delete late', new SendGates());
  const log: string[] = [];
  const sink = (name: string): Sink => ({
    clear: () => log.push(`${name} clear`),
    show: () => log.push(`${name} show`),
    fail: (e, asked) => log.push(`${name} fail: ${failedAs(asked ?? null, e).text}`),
    partly: (text) => log.push(`${name} ${text}`),
  });
  box.enter();
  box.receives(sink('dialog'), () => log.push('dialog closes'));
  let answer: (r: DeleteResult) => void = () => {};
  let fail: (e: Error) => void = () => {};
  const run = () => new Promise<DeleteResult>((r, j) => ((answer = r), (fail = j)));
  const sending = box.sendDelete(sink('dialog'), sink('page'), null, 'couldn’t delete the title', 'A Show', both, run, {
    close: () => log.push('close'),
    toList: () => log.push('list'),
    stillHere: () => here,
    listChanged: () => log.push('list changed'),
    show: () => log.push('shows'),
  });
  t.mock.timers.tick(SEND_LIMIT_MS);
  assert.equal(await sending, false);
  log.length = 0;
  if ('failure' in end) fail(end.failure);
  else answer({ deleted: true, itemsRemoved: 3, filesRemoved: 0, packagesRemoved: 0, errors: end.errors });
  await new Promise((r) => setImmediate(r));
  return log;
}

test('a late answer with something kept shows in the open dialog, which stays', async (t) => {
  assert.deepEqual(await late(t, { errors: ['kept'] }), ['list changed', 'dialog clear', 'shows']);
});

test('a late answer with something kept, the dialog left, is said on the page and opens nothing', async (t) => {
  assert.deepEqual(await late(t, { errors: ['kept'] }, { open: false }), ['list changed', 'page deleted', 'dialog closes']);
});

test('a late answer where all went takes the admin still on the title’s page to the list', async (t) => {
  assert.deepEqual(await late(t, { errors: [] }), ['list changed', 'close', 'list']);
});

test('a late answer where all went, the admin elsewhere, takes them nowhere', async (t) => {
  assert.deepEqual(await late(t, { errors: [] }, { here: false }), ['list changed', 'dialog closes']);
});

const unfinished = () => refusal('REMOVAL_UNFINISHED', '2 of 6 items were removed; stopped at x');

test('a refusal after the limit is said where the admin is: the dialog, else the page', async (t) => {
  assert.deepEqual(await late(t, { failure: unfinished() }), ['dialog fail: removal unfinished']);
});

test('a refusal after the limit, the dialog left and the admin elsewhere, is the page’s, and the list reads again', async (t) => {
  assert.deepEqual(await late(t, { failure: unfinished() }, { open: false, here: false }), ['list changed', 'page fail: removal unfinished']);
});

test('a late failure that is no refusal of the server’s says nothing more', async (t) => {
  assert.deepEqual(await late(t, { failure: new Error('katalog-manager 502') }), []);
});
