// K.C1: the views build what the design system has from its parts, read
// from the source so that a view drawing its own again fails here: a row's
// actions in the action menu, at most one emphasized action in a view, what
// an action did as a toast or a banner, and asking first in a dialog.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const dir = new URL('./katalog/', import.meta.url);
const views = readdirSync(dir).filter((f) => f.endsWith('.tsx'));
const read = (f: string) => readFileSync(new URL(f, dir), 'utf8');

test('no view asks with the browser’s own confirm', () => {
  for (const f of views) assert.doesNotMatch(read(f), /\bconfirm\(/, f);
});

test('no view writes what an action did as a line of its own: a toast or a banner says it', () => {
  for (const f of views) {
    assert.doesNotMatch(read(f), /kat__ok/, f);
    assert.doesNotMatch(read(f), /\{msg && /, f);
  }
});

test('a read that failed is the design system’s banner or empty state, not a line of red text', () => {
  for (const f of views) assert.doesNotMatch(read(f), /className="kat__err">(error|tracks unavailable)/, f);
});

test('there are views to read, and every one is read', () => {
  assert.ok(views.length >= 12, String(views.length));
  for (const f of ['ScanView.tsx', 'SettingsView.tsx', 'NeedsAttention.tsx', 'PersonDetail.tsx']) assert.ok(views.includes(f), f);
});

test('a view has one emphasized action at most', () => {
  for (const f of views) {
    const n = (read(f).match(/emphasized: true|variant="primary"/g) ?? []).length;
    assert.ok(n <= 1, `${f}: ${n}`);
  }
  for (const f of ['ScanView.tsx', 'ProcessingView.tsx', 'SettingsView.tsx']) assert.match(read(f), /emphasized: true/, f);
});

test('the views’ actions are the design system’s toolbar', () => {
  for (const f of views) assert.doesNotMatch(read(f), /className="kat__toolbar"/, f);
  for (const f of ['ScanView.tsx', 'ProcessingView.tsx', 'SettingsView.tsx', 'ActivityView.tsx', 'SeriesStructure.tsx']) assert.match(read(f), /<Toolbar\b/, f);
});

test('a setting’s row has its actions in the action menu, and deleting asks first in a dialog', () => {
  const s = read('SettingsView.tsx');
  assert.match(s, /<ActionMenu[\s\S]*items=\{settingActions\(r\)/);
  assert.match(s, /askFirst\(asking\.action/);
  assert.match(s, /variant="danger"/);
});

test('an API key’s row has the same menu, and clear asks first: no button of its own removes a key', () => {
  const s = read('SettingsView.tsx');
  assert.match(s, /settingActions\(\{ isSecret: true/);
  assert.match(s, /setAsking\(\{ action: 'clear'/);
  // CLEAR_SECRET is sent from one place only: the dialog's confirm
  assert.equal((s.match(/CLEAR_SECRET, \{/g) ?? []).length, 1);
  assert.doesNotMatch(s, /run\('clear'\)/);
  assert.doesNotMatch(s, /<Button[^>]*>\s*clear\s*<\/Button>/);
  assert.doesNotMatch(s, /placeholder=/);
});

test('an action that fails says what it couldn’t do and keeps the error under details, in every view', () => {
  for (const f of views) {
    const s = read(f);
    assert.doesNotMatch(s, /outcome\.fail\(\s*e\s*\)/, `${f}: a banner of the raw error`);
    assert.doesNotMatch(s, /outcome\.show\(true, [`'"]/, `${f}: a toast of its own words`);
    assert.doesNotMatch(s, /\btoast\((?!TOASTS\.|text|s\.toast)/, `${f}: a toast of its own words`);
  }
});

test('the settings view runs its actions through the one helper, so a failure is never swallowed', () => {
  const s = read('SettingsView.tsx');
  assert.match(s, /outcome\.attempt\(asked,/);
  assert.match(s, /couldnt\('delete'/);
  assert.match(s, /couldnt\('clear'/);
  assert.doesNotMatch(s, /catch \(e\) \{\s*\}/);
  assert.match(s, /\{outcome\.banner\}/);
});

test('every view that shows an outcome shows its banner, and runs its actions through the helper', () => {
  for (const f of views) {
    const s = read(f);
    if (!/useOutcome\(\)/.test(s) || f === 'useOutcome.tsx') continue;
    assert.match(s, /\{outcome\.banner\}/, f);
    assert.match(s, /outcome\.attempt\(/, f);
  }
});

test('a read that failed has try again, in every view', () => {
  for (const f of views) {
    const s = read(f);
    for (const m of s.matchAll(/<ReadFailed\b[^>]*>/g)) assert.match(m[0], /onRetry=/, `${f}: ${m[0]}`);
    for (const m of s.matchAll(/<CouldntLoad\b[^>]*>/g)) assert.match(m[0], /onRetry=/, `${f}: ${m[0]}`);
  }
});

test('needs attention is built on the console’s state helpers', () => {
  const s = read('NeedsAttention.tsx');
  for (const h of [/<Loading\b/, /<CouldntLoad\b/, /<ReadFailed\b/, /useOutcome\(\)/]) assert.match(s, h);
  assert.doesNotMatch(s, /<Spinner\b|\btoast\(|<Banner\b/);
  // a part that failed to read again keeps its rows: the banner stands over them, the error state only without rows
  assert.match(s, /failed\.error && failed\.data &&[^\n]*<ReadFailed/);
  assert.match(s, /failed\.error && !failed\.data \?/);
  assert.match(s, /rules\.error && rules\.data &&[^\n]*<ReadFailed/);
  assert.match(s, /rules\.error && !rules\.data \?/);
  // try again reads the part again
  assert.equal((s.match(/onRetry=\{failed\.reload\}/g) ?? []).length, 2);
  assert.equal((s.match(/onRetry=\{rules\.reload\}/g) ?? []).length, 2);
});

test('every retry button has its own name', () => {
  for (const f of views) {
    for (const part of read(f).split('<Button').slice(1)) {
      const head = part.slice(0, part.indexOf('</Button>'));
      if (/>\s*[Rr]etry\s*$/.test(head)) assert.match(head, /aria-label=/, `${f}: a retry button without its own name`);
    }
  }
});

test('the rules view reads the navigation’s count again when a check finishes', () => {
  const s = read('RulesView.tsx');
  assert.match(s, /checkFinished\(lastCheck\.current, checkedAt\)\) \{\s*refetchAll\(\);\s*[^]*?rereadCounts\(\);/);
});
