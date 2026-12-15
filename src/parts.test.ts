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
  assert.match(s, /outcome\.submit\(\s*asked,/);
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
    assert.match(s, /outcome\.(attempt|submit|fail)\(/, f);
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

// the body of a function of a view's source, from its signature to the next
// one at the same indent
function bodyOf(source: string, signature: RegExp): string {
  const m = signature.exec(source);
  assert.ok(m, String(signature));
  const rest = source.slice(m.index);
  const end = rest.search(/\n(?:  )?\}\n/);
  return rest.slice(0, end < 0 ? rest.length : end);
}

test('a dialog that sends closes only where it was done: through submit, never a close of its own after the send', () => {
  const item = read('ItemDetail.tsx');
  for (const [fn, close] of [
    ['submitIdentify', 'setIdentifyOpen(false)'],
    ['submitEdit', 'setEditOpen(false)'],
    ['unlockMetadata', 'setEditOpen(false)'],
  ] as const) {
    const body = bodyOf(item, new RegExp(`async function ${fn}\\(`));
    assert.match(body, /Out\.submit\(/, fn);
    assert.equal(body.split(close).length - 1, 1, `${fn}: ${close} once, as submit's close`);
    // and a dialog left while it sends has its failure on the page (away)
    assert.ok(body.includes(`() => ${close}, away('${fn === 'submitIdentify' ? 'identify' : 'edit'}'));`), fn);
  }
  // the unlock button no longer closes the edit dialog before it has sent
  assert.doesNotMatch(item, /setEditOpen\(false\);\s*void unlockMetadata/);
  for (const f of ['SettingsView.tsx', 'TrackLanguages.tsx']) {
    const s = read(f);
    assert.match(s, /outcome\.submit\(/, f);
    assert.doesNotMatch(s, /setErr\(e instanceof Error/, `${f}: a dialog's raw error as its text`);
  }
  // each dialog shows its own failure inside itself
  assert.equal((item.match(/\{(identify|edit|delete|reencode)Out\.banner\}/g) ?? []).length, 4);
  assert.match(read('ProcessingView.tsx'), /\{allOutcome\.banner\}/);
  assert.match(read('RulesView.tsx'), /\{outcome\.banner\}/);
  assert.equal((read('SettingsView.tsx').match(/\{outcome\.banner\}/g) ?? []).length, 3);
});

test('no dialog shows the raw message as its text, and none closes in a finally', () => {
  const item = read('ItemDetail.tsx');
  assert.doesNotMatch(item, /delete failed:|setDelErr|setReErr|reErr/);
  assert.doesNotMatch(read('SettingsView.tsx'), /finally \{[^}]*setAsking\(null\)/);
  assert.doesNotMatch(read('ProcessingView.tsx'), /finally \{[^}]*setConfirmAll\(false\)/);
});

test('a re-encode that started only some titles is the banner with its counts; the toast only where all started', () => {
  const body = bodyOf(read('ItemDetail.tsx'), /async function submitReencode\(/);
  assert.match(body, /how === 'partly'\) outcome\.partly\(PARTLY_REENCODED, reencodeFacts\(/);
  assert.match(body, /else outcome\.show\(true, TOASTS\.reencoding\)/);
});

test('a read that failed names what it could not read, in every view', () => {
  for (const f of views) {
    for (const tag of read(f).match(/<ReadFailed\b[^>]*>/g) ?? []) assert.match(tag, /\bwhat="[^"]+"/, `${f}: ${tag}`);
  }
});

test('a person the catalog no longer holds is the empty state with back, not a line of text', () => {
  const s = read('PersonDetail.tsx');
  assert.match(s, /title=\{PERSON_GONE\}/);
  assert.doesNotMatch(s, /person not found/);
});

test('a retry of every failed step: none sent keeps the dialog, some sent is the page’s banner with the counts, all sent a toast', () => {
  const body = bodyOf(read('ProcessingView.tsx'), /async function retryAll\(/);
  assert.match(body, /how === 'none'[\s\S]*allOutcome\.show\(false, couldnt\('retry', 'the failed steps'\)[\s\S]*return;[\s\S]*setConfirmAll\(false\)/);
  assert.match(body, /how === 'partly'\) outcome\.partly\(PARTLY_RETRIED, retryAllFacts\(/);
  assert.match(body, /else outcome\.show\(true, TOASTS\.retried\)/);
});

test('the queue dialog stays open where nothing was queued, with the reason in it', () => {
  const body = bodyOf(read('RulesView.tsx'), /async function submit\(\) \{\s*setBusy\(true\);\s*let sent/);
  assert.match(body, /queueFailure\([\s\S]*outcome\.show\(false, refused\.text, refused\.details\);\s*return;[\s\S]*onQueued\(r, processing\)/);
});

test('a title’s dialog that is left while it sends gives its failure to the page', () => {
  const item = read('ItemDetail.tsx');
  assert.equal((item.match(/away\('(identify|edit)'\)/g) ?? []).length, 3);
  assert.match(item, /\(openNow\.current\.reencode \? reencodeOut : outcome\)\.fail\(/);
  assert.match(item, /\(openNow\.current\.delete \? deleteOut : outcome\)\.fail\(/);
});

test('every dialog’s outcome takes the focus to its failure, inside the dialog', () => {
  const n = (f: string) => (read(f).match(/useOutcome\(true\)/g) ?? []).length;
  assert.equal(n('ItemDetail.tsx'), 4);
  assert.equal(n('ProcessingView.tsx'), 1);
  assert.equal(n('RulesView.tsx'), 1);
  assert.equal(n('TrackLanguages.tsx'), 1);
  assert.equal(n('SettingsView.tsx'), 3);
  assert.match(read('useOutcome.tsx'), /if \(inDialog && problem\) holder\.current\?\.focus\(\)/);
});
