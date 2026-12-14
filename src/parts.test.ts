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

test('a view has one emphasized action at most', () => {
  for (const f of ['ScanView.tsx', 'ProcessingView.tsx', 'SettingsView.tsx', 'ActivityView.tsx', 'CatalogList.tsx', 'NeedsAttention.tsx']) {
    const n = (read(f).match(/emphasized: true|variant="primary"/g) ?? []).length;
    assert.ok(n <= 1, `${f}: ${n}`);
  }
  for (const f of ['ScanView.tsx', 'ProcessingView.tsx', 'SettingsView.tsx']) assert.match(read(f), /emphasized: true/, f);
});

test('the views’ actions are the design system’s toolbar', () => {
  for (const f of ['ScanView.tsx', 'ProcessingView.tsx', 'SettingsView.tsx', 'ActivityView.tsx', 'SeriesStructure.tsx']) {
    assert.match(read(f), /<Toolbar\b/, f);
    assert.doesNotMatch(read(f), /className="kat__toolbar"/, f);
  }
});

test('a setting’s row has its actions in the action menu, and deleting asks first in a dialog', () => {
  const s = read('SettingsView.tsx');
  assert.match(s, /<ActionMenu[\s\S]*items=\{settingActions\(r\)/);
  assert.match(s, /askFirst\(asking\.action/);
  assert.match(s, /variant="danger"/);
});
