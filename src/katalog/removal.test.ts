import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeOf } from '../lib/errors.ts';
import type { DeleteResult } from './deletion.ts';
import { DialogSend, SEND_LIMIT_MS, SendGates, failedAs, type Sink } from './outcome.ts';
import {
  chosen,
  deleteLabel,
  deleteMutation,
  keptCount,
  notPreviewedHere,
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
    ['seasons', '2'], ['episodes', '8'], ['media files', 'kept'], ['packages', 'kept'], ['next scan', 're-imports'], ['undo', 'none'],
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

test('the episodes shown before a refused send stand beside the new number, where it changed', () => {
  assert.deepEqual(facts('series', preview, none, 7).slice(1, 3), [['episodes', '8'], ['episodes before', '7']]);
  assert.ok(!facts('series', preview, none, 8).some(([name]) => name === 'episodes before'));
});

test('without a preview the dialog says only what needs none, and takes nothing from disk', () => {
  assert.deepEqual(facts('series', null, none), [['media files', 'kept'], ['packages', 'kept'], ['next scan', 're-imports'], ['undo', 'none']]);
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

// a delete that answers after the limit, its dialog open or left
async function late(t: import('node:test').TestContext, errors: string[], open = true) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const box = new DialogSend(open, 'delete late', new SendGates());
  const log: string[] = [];
  const sink = (name: string): Sink => ({
    clear: () => log.push(`${name} clear`),
    show: () => log.push(`${name} show`),
    fail: () => log.push(`${name} fail`),
    partly: (text) => log.push(`${name} ${text}`),
  });
  box.enter();
  box.receives(sink('dialog'), () => log.push('dialog closes'));
  let answer: (r: DeleteResult) => void = () => {};
  const sending = box.sendDelete(sink('dialog'), sink('page'), null, 'x', 'A Show', both, () => new Promise((r) => (answer = r)), {
    close: () => log.push('close'),
    toList: () => log.push('list'),
    stillHere: () => true,
    show: () => log.push('shows'),
  });
  t.mock.timers.tick(SEND_LIMIT_MS);
  assert.equal(await sending, false);
  log.length = 0;
  answer({ deleted: true, itemsRemoved: 3, filesRemoved: 0, packagesRemoved: 0, errors });
  await new Promise((r) => setImmediate(r));
  return log;
}

test('a late answer with something kept shows in the open dialog, which stays', async (t) => {
  assert.deepEqual(await late(t, ['kept']), ['dialog clear', 'shows']);
});

test('a late answer with something kept, the dialog left, is said on the page and opens nothing', async (t) => {
  assert.deepEqual(await late(t, ['kept'], false), ['page deleted', 'dialog closes']);
});

test('a late answer where all went closes the dialog, and opens none', async (t) => {
  assert.deepEqual(await late(t, []), ['dialog closes']);
});
