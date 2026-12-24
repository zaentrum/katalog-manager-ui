import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goingChanged, goingOf, leftoverKind, leftoverState, partlyRemoved, type Leftover, type LeftoverRemoval } from './leftovers.ts';

const row = (path: string, state = 'REMOVABLE', sizeBytes: number | null = 1_000_000): Leftover => ({
  titleId: 't', title: 'T', removedAt: null, kind: 'PACKAGE', path, sizeBytes, state, detail: null,
});
const done = (over: Partial<LeftoverRemoval> = {}): LeftoverRemoval => ({ removed: 2, bytes: 2_000_000, kept: [], unread: [], ...over });
const shown = [row('/a'), row('/b'), row('/c', 'KEPT')];

test('every state has its word, and one the console does not know is unknown', () => {
  const words = ['LINK', 'UNREADABLE', 'UNKNOWN', 'IN_USE', 'ORIGINAL', 'RESTORABLE', 'KEPT', 'WRITTEN', 'REMOVABLE', 'NEW_STATE', 'toString'].map((s) => leftoverState(s).text);
  assert.deepEqual(words, ['link', 'unreadable', 'unknown', 'in use', 'original', 'can be taken in again', 'kept by the removal', 'being written', 'removable', 'unknown', 'unknown']);
  assert.deepEqual(['HANDOFF', 'PACKAGE', 'X'].map(leftoverKind), ['handoff', 'package', '—']);
});

test('only a removable folder goes', () => {
  assert.deepEqual(goingOf(shown).map((r) => r.path), ['/a', '/b']);
});

test('what goes changed: another folder or another size, not another order or a folder that stays', () => {
  assert.equal(goingChanged(shown, [row('/b'), row('/a'), row('/d', 'LINK')]), false);
  assert.equal(goingChanged(shown, [row('/a')]), true);
  assert.equal(goingChanged(shown, [row('/a'), row('/b'), row('/d')]), true);
  assert.equal(goingChanged(shown, [row('/a'), row('/b', 'REMOVABLE', 5)]), true);
});

test('done where every folder shown went, the one that was to stay kept', () => {
  assert.equal(partlyRemoved(shown, done()), null);
  assert.equal(partlyRemoved(shown, done({ kept: [{ path: '/c', state: 'KEPT', detail: null }] })), null);
});

test('a folder kept is not done: it is named with its state', () => {
  const p = partlyRemoved(shown, done({ removed: 1, kept: [{ path: '/b', state: 'WRITTEN', detail: 'made again: /b' }] }));
  assert.equal(p?.text, 'partly removed');
  assert.deepEqual(p?.facts.map((f) => [f.name, f.value]).slice(2), [['kept', '/b'], ['state', 'being written'], ['details', 'made again: /b']]);
  // kept where every folder shown counts as removed: one made again in its place
  assert.ok(partlyRemoved(shown, done({ kept: [{ path: '/a', state: 'WRITTEN', detail: null }] })));
});

test('a folder that could not be read is not done, and fewer folders than shown are not', () => {
  assert.deepEqual(partlyRemoved(shown, done({ unread: ['/u'] }))?.facts.at(-1), { name: 'not read', value: '/u' });
  assert.ok(partlyRemoved(shown, done({ removed: 1 })));
  assert.equal(partlyRemoved(shown, done({ removed: 0 }))?.text, 'not removed');
});
