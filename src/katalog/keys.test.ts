import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendsOnEnter } from './keys.ts';

test('Enter alone in a one-line field sends its dialog', () => {
  assert.equal(sendsOnEnter({ key: 'Enter' }, false), true);
  assert.equal(sendsOnEnter({ key: 'Enter', shiftKey: false, isComposing: false }, false), true);
});

test('no other key sends, nor Enter with a modifier, while composing, or while sending', () => {
  for (const key of ['a', 'Tab', ' ', 'Escape', 'ArrowDown']) assert.equal(sendsOnEnter({ key }, false), false, key);
  for (const m of ['shiftKey', 'ctrlKey', 'metaKey', 'altKey', 'isComposing'] as const) assert.equal(sendsOnEnter({ key: 'Enter', [m]: true }, false), false, m);
  assert.equal(sendsOnEnter({ key: 'Enter' }, true), false);
});

test('a held Enter sends once: the key repeat never sends', () => {
  assert.equal(sendsOnEnter({ key: 'Enter', repeat: false }, false), true);
  assert.equal(sendsOnEnter({ key: 'Enter', repeat: true }, false), false);
});
