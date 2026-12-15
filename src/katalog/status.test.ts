import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { fmtTime, statusState } from './status.ts';

test('a status is in the design system’s state: done a success, a failure a warning, work under way information', () => {
  for (const s of ['complete', 'done', 'completed']) assert.equal(statusState(s), 'success', s);
  for (const s of ['failed', 'partial_failure']) assert.equal(statusState(s), 'warning', s);
  for (const s of ['processing', 'queued', 'in_progress', 'pending']) assert.equal(statusState(s), 'information', s);
  // a word the console doesn't know, and none at all
  for (const s of ['skipped', 'not_applicable', 'unknown', '', null, undefined]) assert.equal(statusState(s), 'neutral', String(s));
});

test('a time is written one way: day, short month, year, 24-hour time; a dash for none', () => {
  const at = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo, d, h, mi).toISOString();
  assert.equal(fmtTime(at(2026, 11, 15, 1, 0)), '15 dec 2026, 01:00');
  assert.equal(fmtTime(at(2026, 11, 15, 0, 12)), '15 dec 2026, 00:12');
  assert.equal(fmtTime(at(2026, 0, 3, 13, 5)), '3 jan 2026, 13:05');
  assert.equal(fmtTime(at(2026, 8, 30, 23, 59)), '30 sep 2026, 23:59');
  // never the browser's short form ("12/15/26, 1:00 AM"), in whatever language
  for (const l of ['en-US', 'de-CH', 'fr-FR', 'ja-JP']) {
    const was = Date.prototype.toLocaleString;
    Date.prototype.toLocaleString = function () {
      return `locale ${l}`;
    };
    try {
      assert.equal(fmtTime(at(2026, 11, 15, 1, 0)), '15 dec 2026, 01:00', l);
    } finally {
      Date.prototype.toLocaleString = was;
    }
  }
  for (const none of [null, undefined, '']) assert.equal(fmtTime(none), '—');
  assert.equal(fmtTime('not a time'), 'not a time');
});

test('no code writes a time or a date its own way: one function, no browser format', () => {
  const files: string[] = [];
  const walk = (dir: URL) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(new URL(`${e.name}/`, dir));
      else if (/\.tsx?$/.test(e.name) && !e.name.endsWith('.test.ts')) files.push(new URL(e.name, dir).pathname);
    }
  };
  walk(new URL('../', import.meta.url));
  assert.ok(files.length > 20);
  const forms = /toLocaleDateString|toLocaleTimeString|DateTimeFormat|dateStyle|timeStyle|toDateString|toTimeString|toUTCString|toGMTString/;
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    assert.doesNotMatch(src, forms, f);
    // toLocaleString is for a number's thousands separators only, never a date
    for (const m of src.matchAll(/(\w+)\.toLocaleString\(([^)]*)\)/g)) {
      assert.equal(m[1], 'n', `${f}: ${m[0]}`);
      assert.equal(m[2], "'en-US'", `${f}: ${m[0]}`);
    }
  }
});
