import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ASSETS_POPIN, BY_RULE_POPIN, CREDITS_POPIN, RESULTS_POPIN, SCANS_POPIN, SETTINGS_POPIN, TITLES_POPIN, TRACKS_POPIN } from './tables.ts';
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

test('the rules’ titles drop their columns under the row at the data table’s own widths', () => {
  assert.deepEqual(RESULTS_POPIN, { low: 720, medium: 720 });
});
