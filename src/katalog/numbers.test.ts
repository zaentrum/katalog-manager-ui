import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fmtCount } from './numbers.ts';

test('a count is written as the language writes it, a zero as "0"', () => {
  assert.equal(fmtCount(2500, 'en'), '2,500');
  assert.equal(fmtCount(2500, 'de'), '2.500');
  assert.equal(fmtCount(1234567, 'de'), '1.234.567');
  assert.equal(fmtCount(0, 'en'), '0');
  assert.equal(fmtCount(7, 'de'), '7');
  // a language the browser does not know falls back to English
  assert.equal(fmtCount(2500, 'xx-not-a-language-at-all-'), '2,500');
});

test('with no document the language is English', () => {
  assert.equal(fmtCount(2500), '2,500');
});
