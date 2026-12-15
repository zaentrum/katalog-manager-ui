import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  ASSETS_POPIN,
  BY_RULE_POPIN,
  CREDITS_POPIN,
  RESULTS_POPIN,
  RESULTS_WIDE_QUERY,
  SCANS_POPIN,
  SETTINGS_POPIN,
  TITLES_POPIN,
  TRACKS_POPIN,
  resultsPopin,
} from './tables.ts';
import { FAILED_POPIN, STEPS_POPIN } from './processing.ts';

test('every table’s popin widths are widths: the low columns drop no later than the medium ones', () => {
  const all = { SCANS_POPIN, SETTINGS_POPIN, TITLES_POPIN, ASSETS_POPIN, BY_RULE_POPIN, TRACKS_POPIN, CREDITS_POPIN, RESULTS_POPIN, FAILED_POPIN, STEPS_POPIN };
  for (const [name, p] of Object.entries(all)) {
    assert.ok(Number.isInteger(p.low) && Number.isInteger(p.medium), name);
    assert.ok(p.medium > 0 && p.low >= p.medium, name);
  }
});

test('the tables wider than a phone’s 350 px box drop their low columns there', () => {
  for (const p of [SCANS_POPIN, TITLES_POPIN, TRACKS_POPIN, CREDITS_POPIN, RESULTS_POPIN]) assert.ok(p.low >= 350);
  // and keep the medium ones in a box that holds them: settings and by-rule hold every column in 350 px
  assert.ok(SETTINGS_POPIN.low < 350 && BY_RULE_POPIN.low < 350);
});

// The numbers themselves: each is the width the table needs (measured in the
// harness, with the widest rows the mock holds) plus one. A table that fits
// at its number and is wider below it keeps these; a change of one needs a
// new measurement, so it is a change of this test too.
test('every table’s popin widths are the measured need plus one', () => {
  assert.deepEqual(SCANS_POPIN, { low: 438, medium: 311 });
  assert.deepEqual(SETTINGS_POPIN, { low: 323, medium: 230 });
  assert.deepEqual(TITLES_POPIN, { low: 585, medium: 422 });
  assert.deepEqual(ASSETS_POPIN, { low: 374, medium: 237 });
  assert.deepEqual(BY_RULE_POPIN, { low: 347, medium: 272 });
  assert.deepEqual(TRACKS_POPIN, { low: 720, medium: 419 });
  assert.deepEqual(CREDITS_POPIN, { low: 484, medium: 223 });
  assert.deepEqual(FAILED_POPIN, { low: 700, medium: 500 });
  assert.deepEqual(STEPS_POPIN, { low: 622, medium: 455 });
});

test('the rules’ titles drop their columns under the row at the data table’s own widths', () => {
  assert.deepEqual(RESULTS_POPIN, { low: 720, medium: 720 });
});

test('the rules’ titles pop in by the screen’s width alone: never on a wide screen, always on a narrow one', () => {
  assert.deepEqual(resultsPopin(true), { low: 0, medium: 0 });
  assert.deepEqual(resultsPopin(false), RESULTS_POPIN);
  // the screen's switch is the stylesheet's, the same query
  assert.equal(RESULTS_WIDE_QUERY, '(min-width: 45.0625rem)');
  const css = readFileSync(new URL('./katalog.css', import.meta.url), 'utf8');
  assert.ok(css.includes(`@media ${RESULTS_WIDE_QUERY}`));
  const view = readFileSync(new URL('./RulesView.tsx', import.meta.url), 'utf8');
  assert.match(view, /popinBelow=\{resultsPopin\(wide\)\}/);
  assert.match(view, /useMediaQuery\(RESULTS_WIDE_QUERY\)/);
});
