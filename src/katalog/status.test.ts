import assert from 'node:assert/strict';
import { test } from 'node:test';
import { statusState } from './status.ts';

test('a status is in the design system’s state: done a success, a failure a warning, work under way information', () => {
  for (const s of ['complete', 'done', 'completed']) assert.equal(statusState(s), 'success', s);
  for (const s of ['failed', 'partial_failure']) assert.equal(statusState(s), 'warning', s);
  for (const s of ['processing', 'queued', 'in_progress', 'pending']) assert.equal(statusState(s), 'information', s);
  // a word the console doesn't know, and none at all
  for (const s of ['skipped', 'not_applicable', 'unknown', '', null, undefined]) assert.equal(statusState(s), 'neutral', String(s));
});
