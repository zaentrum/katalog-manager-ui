import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  ASSETS_ONE_FILE_FROM,
  ASSETS_POPIN,
  ONE_FILE_POPIN,
  BY_RULE_POPIN,
  CREDITS_POPIN,
  FIELDS_POPIN,
  RESULTS_POPIN,
  RESULTS_WIDE_QUERY,
  SCANS_POPIN,
  OLDER_SCANS_POPIN,
  SETTINGS_POPIN,
  SERIES_GAPS_POPIN,
  MISSING_POPIN,
  TITLES_POPIN,
  TRACKS_POPIN,
  STORAGES_POPIN,
  STORAGES_PASSING_POPIN,
  MOVES_POPIN,
  resultsPopin,
  TITLES_NARROW_REM,
  TITLES_POSTER_REM,
  narrowerThan,
} from './tables.ts';
import { FAILED_POPIN, STEPS_POPIN } from './processing.ts';

test('every table’s popin widths are widths: the low columns drop no later than the medium ones', () => {
  const all = { SCANS_POPIN, OLDER_SCANS_POPIN, SETTINGS_POPIN, SERIES_GAPS_POPIN, MISSING_POPIN, TITLES_POPIN,ASSETS_POPIN, BY_RULE_POPIN, TRACKS_POPIN, CREDITS_POPIN, FIELDS_POPIN, RESULTS_POPIN, FAILED_POPIN, STEPS_POPIN, STORAGES_POPIN, STORAGES_PASSING_POPIN, MOVES_POPIN };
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

test('K.C4: a narrow box of the view titles loses the poster, and with larger text type and status drop under the title', () => {
  const posterless = (box: number, font: number) => narrowerThan(box, font, TITLES_POSTER_REM);
  const alone = (box: number, font: number) => narrowerThan(box, font, TITLES_NARROW_REM);
  // a 320 px phone's box keeps three columns without the poster, a 390 px one the poster too
  assert.deepEqual([posterless(278, 16), alone(278, 16)], [true, false]);
  assert.deepEqual([posterless(348, 16), alone(348, 16)], [false, false]);
  // the same phones with the text at 200 %: the title alone
  assert.deepEqual([alone(254, 32), alone(324, 32)], [true, true]);
  // a wide box keeps its columns with large text too, and one not laid out yet is not narrow
  assert.equal(alone(700, 32), false);
  assert.deepEqual([posterless(0, 16), alone(0, 16)], [false, false]);
});

// The numbers themselves: each is the width the table needs (measured in the
// harness, with the widest rows the mock holds) plus one. A table that fits
// at its number and is wider below it keeps these; a change of one needs a
// new measurement, so it is a change of this test too. The view titles' medium
// edge is the specification's 480 px instead, where its second columns move
// though the table would still fit, and so are both edges of the view scans.
// Scans of an older katalog-manager keep the numbers of the view as it was.
test('every table’s popin widths are the measured need plus one', () => {
  assert.deepEqual(SCANS_POPIN, { low: 720, medium: 480 });
  assert.deepEqual(OLDER_SCANS_POPIN, { low: 479, medium: 344 });
  assert.deepEqual(SETTINGS_POPIN, { low: 323, medium: 230 });
  assert.deepEqual(TITLES_POPIN, { low: 871, medium: 480 });
  // K.C41: all columns in the 976 px box of a 1280 px screen, as the figure has them
  assert.deepEqual(SERIES_GAPS_POPIN, { low: 961, medium: 480 });
  assert.deepEqual(MISSING_POPIN, { low: 480, medium: 480 });
  assert.deepEqual(ASSETS_POPIN, { low: 1134, medium: 585 });
  // a title's files take one column for kind, storage and path from here up to
  // ASSETS_POPIN.low, and then nothing drops
  assert.equal(ASSETS_ONE_FILE_FROM, 958);
  assert.deepEqual(ONE_FILE_POPIN, { low: 0, medium: 0 });
  assert.deepEqual(BY_RULE_POPIN, { low: 347, medium: 272 });
  assert.deepEqual(TRACKS_POPIN, { low: 720, medium: 419 });
  assert.deepEqual(CREDITS_POPIN, { low: 484, medium: 223 });
  assert.deepEqual(FAILED_POPIN, { low: 700, medium: 500 });
  assert.deepEqual(STEPS_POPIN, { low: 626, medium: 455 });
  assert.deepEqual(STORAGES_POPIN, { low: 727, medium: 480 });
  assert.deepEqual(STORAGES_PASSING_POPIN, { low: 903, medium: 480 });
  // K.C38: a file's path wraps where it must, so these are the leftovers' edges
  assert.deepEqual(MOVES_POPIN, { low: 720, medium: 480 });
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
