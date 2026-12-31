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

test('K.C1: no view draws an empty state as a line of its own: the design system’s empty state says it', () => {
  for (const f of views) {
    assert.doesNotMatch(read(f), /empty=\{<Text\b/, f);
    assert.doesNotMatch(read(f), /<Text\b[^>]*>\s*(\{EMPTY\.|no [a-z ]+\.<)/, f);
  }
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
  for (const f of ['ScanView.tsx', 'ProcessingView.tsx', 'SettingsView.tsx', 'ActivityView.tsx', 'CatalogList.tsx']) assert.match(read(f), /<Toolbar\b/, f);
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
  assert.match(s, /openAsk\('clear'/);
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
  assert.match(s, /askDialog\.send\(\s*asked,/);
  assert.match(s, /couldnt\('delete'/);
  assert.match(s, /couldnt\('clear'/);
  assert.doesNotMatch(s, /catch \(e\) \{\s*\}/);
  // the page's banner, and each dialog's own inside it
  assert.match(s, /\{page\.banner\}/);
  assert.match(s, /\{askDialog\.banner\}/);
});

test('every view that shows an outcome shows its banner, and runs its actions through the helper', () => {
  for (const f of views) {
    const s = read(f);
    // the layout's outcome has no action of its own: it is where a left view's failure shows
    if (!/useOutcome\(\)/.test(s) || f === 'useOutcome.tsx' || f === 'KatalogLayout.tsx') continue;
    assert.match(s, /\{(outcome|page)\.banner\}/, f);
    assert.match(s, /(outcome|page|\w+Dialog|dialog|all)\.(attempt|submit|fail|send)\(/, f);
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

test('K.C1: no view draws a list of names and values, a card, a button or a box’s label of its own', () => {
  for (const f of views) {
    const s = read(f);
    assert.doesNotMatch(s, /<dl\b|<dt\b/, `${f}: a list of names and values of its own`);
    assert.doesNotMatch(s, /kat__panel|kat__kv\b/, `${f}: a card or a list of its own`);
    // two buttons are the console's own: the by-rule table's rule, drawn as a
    // link and pressed like a toggle — the design system's link is an address —
    // and a season's header, which opens and closes: the design system has no
    // part for that
    assert.doesNotMatch(s.replace(/<button type="button" className="kat__(rulebtn|season-button)"/, ''), /<button\b/, `${f}: a button of its own`);
    assert.doesNotMatch(s, /<label\b/, `${f}: a label around a part that has its own`);
  }
});

test('K.C1: an action on one row is in the row’s menu, not a button of its own', () => {
  for (const f of views) {
    for (const part of read(f).split('<Button').slice(1)) {
      const head = part.slice(0, part.indexOf('</Button>'));
      assert.doesNotMatch(head, />\s*(retry|process again|set language)\s*$/, `${f}: a row’s action as a button`);
    }
  }
});

test('K.C1: every row’s menu names its row', () => {
  for (const f of ['FailedSteps.tsx', 'RulesView.tsx', 'SettingsView.tsx', 'StepTimeline.tsx', 'TrackLanguages.tsx']) {
    const menus = read(f).match(/<ActionMenu\b[\s\S]*?\/>/g) ?? [];
    assert.ok(menus.length > 0, `${f}: no menu`);
    for (const m of menus) assert.match(m, /label=\{(actionsFor\(|rowControlNames\(r\)\.menu\})/, f);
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
  for (const [fn, hook, close] of [
    ['submitIdentify', 'identifyDialog', 'setIdentifyOpen(false)'],
    ['submitEdit', 'editDialog', 'setEditOpen(false)'],
    ['unlockMetadata', 'editDialog', 'setEditOpen(false)'],
    ['submitReencode', 'reencodeDialog', 'setReOpen(false)'],
  ] as const) {
    const body = bodyOf(item, new RegExp(`async function ${fn}\\(`));
    assert.match(body, new RegExp(`${hook}\\.send\\(`), fn);
    assert.equal(body.split(close).length - 1, 1, `${fn}: ${close} once, as send's close`);
  }
  // the delete dialog closes and leaves for the list in its close, where it was done
  const del = bodyOf(item, /async function submitDelete\(/);
  assert.match(del, /deleteDialog\.sendDelete\(/);
  assert.equal(del.split('setDelOpen(false)').length - 1, 1);
  // the unlock button no longer closes the edit dialog before it has sent
  assert.doesNotMatch(item, /setEditOpen\(false\);\s*void unlockMetadata/);
  // every other dialog sends through the one hook of the view that opens it
  for (const [f, n] of [['SettingsView.tsx', 3], ['TrackLanguages.tsx', 1], ['ProcessingView.tsx', 1], ['RulesView.tsx', 1]] as const) {
    const s = read(f);
    assert.equal((s.match(/\bdialog\.send\(|\b\w+Dialog\.send\(|\ball\.send\(/g) ?? []).length, n, f);
    assert.doesNotMatch(s, /setErr\(e instanceof Error/, `${f}: a dialog's raw error as its text`);
  }
  // each dialog shows its own failure inside itself
  // the edit dialog twice: the fields' dialog is handed it, and the one of a
  // catalog without sources draws it
  assert.equal((item.match(/\{(identify|edit|delete|reencode)Dialog\.banner\}/g) ?? []).length, 5);
  const fields = read('FieldsDialog.tsx');
  assert.match(fields, /\{banner\}/);
  assert.equal((fields.match(/await send\(/g) ?? []).length, 2);
  assert.doesNotMatch(fields, /onClose\(\)/);
  assert.match(read('ProcessingView.tsx'), /\{all\.banner\}/);
  assert.match(read('RulesView.tsx'), /banner=\{dialog\.banner\}/);
  assert.match(read('TrackLanguages.tsx'), /banner=\{dialog\.banner\}/);
  const settings = read('SettingsView.tsx');
  assert.match(settings, /\{askDialog\.banner\}/);
  assert.match(settings, /banner=\{editDialog\.banner\}/);
  assert.match(settings, /banner=\{secretDialog\.banner\}/);
});

test('no dialog shows the raw message as its text, and none closes in a finally', () => {
  const item = read('ItemDetail.tsx');
  assert.doesNotMatch(item, /delete failed:|setDelErr|setReErr|reErr/);
  assert.doesNotMatch(read('SettingsView.tsx'), /finally \{[^}]*setAsking\(null\)/);
  assert.doesNotMatch(read('ProcessingView.tsx'), /finally \{[^}]*setConfirmAll\(false\)/);
});

test('a re-encode that started only some titles is the banner with its counts; the toast only where all started', () => {
  const body = bodyOf(read('ItemDetail.tsx'), /async function submitReencode\(/);
  assert.match(body, /how === 'partly'\) return \{ done: true, text: '', partly: \{ text: PARTLY_REENCODED, facts: reencodeFacts\(/);
  assert.match(body, /return \{ done: true, text: TOASTS\.reencoding \}/);
  // none started is a failure, kept in the dialog, with the server's words under details
  assert.match(body, /how === 'none'\) return \{ done: false, text: '', details: d\.reencodeItem\.message \|\| null \}/);
});

test('a read that failed names what it could not read, in every view', () => {
  // (a list's footer and a dialog's question pass on what their view names, so
  // each footer and each such failure is held to a name too)
  for (const f of views) {
    for (const tag of read(f).match(/<ReadFailed\b[^>]*>/g) ?? []) {
      if ((f === 'ListParts.tsx' || f === 'AskFailed.tsx') && tag.includes('what={what}')) continue;
      assert.match(tag, /\bwhat="[^"]+"/, `${f}: ${tag}`);
    }
    for (const tag of read(f).match(/<AskFailed\b[^>]*>/g) ?? []) assert.match(tag, /\bwhat="[^"]+"/, `${f}: ${tag}`);
    for (const tag of read(f).match(/<ListFooter\b[^>]*>/g) ?? []) assert.match(tag, /\bwhat=("[^"]+"|\{words\.what\})/, `${f}: ${tag}`);
  }
});

test('a person the catalog no longer holds is the empty state with back, not a line of text', () => {
  const s = read('PersonDetail.tsx');
  assert.match(s, /title=\{NOT_IN_CATALOG\}/);
  assert.doesNotMatch(s, /person not found/);
  // its twin, a title, says it with the same word
  assert.match(read('ItemDetail.tsx'), /title=\{TITLE_GONE\}/);
});

test('a retry of every failed step goes through the dialog hook, its answer chosen by retryAllAnswer', () => {
  const body = bodyOf(read('ProcessingView.tsx'), /async function retryAll\(/);
  assert.match(body, /all\.send\(\s*couldnt\('retry', 'the failed steps'\)/);
  assert.match(body, /return retryAllAnswer\(d\.retryFailed\)/);
  assert.match(body, /\(\) => setConfirmAll\(false\)/);
  // a send of the view is its own: the busy flag and the open flag are the view's
  assert.match(read('ProcessingView.tsx'), /useDialog\(confirmAll, outcome\.sink, 'retry all', \(\) => \{/);
});

test('the queue dialog stays open where nothing was queued, with the reason in it', () => {
  const body = bodyOf(read('RulesView.tsx'), /function sendQueue\(/);
  assert.match(body, /dialog\.send\(/);
  assert.match(body, /queueFailure\([\s\S]*return \{ done: false, text: '', details: refused\.details \};[\s\S]*queued\(r, p\);/);
  // the refused matches are a banner with a cause, not a sentence as the title
  assert.match(read('RulesView.tsx'), /refusedMatching\(r\) \? refusedBanner\(r\) : null/);
});

test('a title’s five dialogs send through the hook, each its own: no shared busy string, no outcome of its own', () => {
  const item = read('ItemDetail.tsx');
  for (const h of ['identifyDialog', 'editDialog', 'deleteDialog', 'reencodeDialog', 'describeDialog']) {
    assert.equal((item.match(new RegExp(`const ${h} = useDialog\\(`, 'g')) ?? []).length, 1, h);
  }
  // save and unlock are one dialog's: one hook, and each shows its own button as sending
  assert.equal((item.match(/editDialog\.send\(/g) ?? []).length, 2);
  assert.match(item, /loading=\{editing === 'save'\} disabled=\{editDialog\.busy\}/);
  assert.match(item, /loading=\{editing === 'unlock'\}\s*disabled=\{editDialog\.busy\}/);
  // the page's busy string is for the page's own buttons (enrich, package, validate)
  assert.doesNotMatch(item, /setBusy\('(identify|edit|unlock|delete|reencode)'\)/);
  assert.doesNotMatch(item, /busy === '(identify|edit|unlock|delete|reencode)'/);
  assert.doesNotMatch(item, /useOutcome\(true\)|openNow|away\(/);
});

test('a dialog sends once and cannot be typed into while it sends: its fields are disabled by its hook’s busy flag', () => {
  const item = read('ItemDetail.tsx');
  assert.equal((item.match(/disabled=\{identifyDialog\.busy\}/g) ?? []).length, 2);
  assert.equal((item.match(/disabled=\{editDialog\.busy\}/g) ?? []).length, 6);
  // the delete dialog's typed title, and its two boxes, which RemovalBody draws
  assert.equal((item.match(/disabled=\{deleteDialog\.busy\}/g) ?? []).length, 1);
  assert.match(item, /busy=\{deleteDialog\.busy\}/);
  assert.equal((read('RemovalDialog.tsx').match(/disabled=\{busy \|\| !p\}/g) ?? []).length, 2);
  const settings = read('SettingsView.tsx');
  assert.equal((settings.match(/disabled=\{busy\}|disabled=\{!isNew \|\| busy\}/g) ?? []).length, 6);
  assert.equal((read('TrackLanguages.tsx').match(/disabled=\{busy\}/g) ?? []).length, 2);
});

test('the key dialog sends through its own hook, as the setting’s dialogs through theirs', () => {
  const settings = read('SettingsView.tsx');
  const key = bodyOf(settings, /async function saveSecret\(/);
  assert.match(key, /secretDialog\.send\(/);
  assert.doesNotMatch(key, /editDialog|askDialog/);
  const edit = bodyOf(settings, /async function saveSetting\(/);
  assert.match(edit, /editDialog\.send\(/);
  assert.doesNotMatch(edit, /secretDialog|askDialog/);
  assert.match(bodyOf(settings, /async function act\(/), /askDialog\.send\(/);
  // each dialog is opened with its own hook's open flag
  assert.match(settings, /const secretDialog = useDialog\(!!settingSecret, page\.sink, `set key/);
});

test('opening a dialog clears the page’s banner as well as its own, in every view', () => {
  assert.match(read('RulesView.tsx'), /const open = \(p: [^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*dialog\.clear\(\);\s*pageSink\.clear\(\);\s*setProcessing\(/);
  const settings = read('SettingsView.tsx');
  for (const [fn, hook] of [['openSecret', 'secretDialog'], ['openEdit', 'editDialog'], ['openAsk', 'askDialog']]) {
    assert.match(settings, new RegExp(`const ${fn} = \\([^\\n]*\\n\\s*${hook}\\.clear\\(\\);\\s*page\\.clear\\(\\);`), fn);
  }
  assert.match(read('TrackLanguages.tsx'), /dialog\.clear\(\);\s*page\.clear\(\);/);
  const item = read('ItemDetail.tsx');
  for (const h of ['identifyDialog', 'editDialog', 'deleteDialog', 'reencodeDialog', 'describeDialog']) {
    assert.match(item, new RegExp(`${h}\\.clear\\(\\);\\s*outcome\\.clear\\(\\);`), h);
  }
});

test('a view that is left reports its dialog’s failure above the views: the layout holds the sink and its banner', () => {
  const layout = read('KatalogLayout.tsx');
  assert.match(layout, /<AboveViews\.Provider value=\{above\.sink\}>\s*\{\/\*[^*]*\*\/\}\s*\{above\.banner\}\s*<Outlet \/>/);
  // it goes at the next change of path, and a dismissed one gives the focus to the main region
  assert.match(layout, /const above = useOutcome\(false, true\)/);
  assert.match(layout, /aboveFollows\(shownAt\.current, loc\.pathname, aboveShown\);\s*shownAt\.current = r\.at;\s*if \(r\.clear\) clearAbove\(\);/);
  assert.match(layout, /<main className="kat" id=\{CONTENT_ID\} tabIndex=\{-1\}>/);
  const hook = read('useOutcome.tsx');
  assert.match(hook, /requestAnimationFrame\(\(\) => main\.focus\(\)\)/);
  assert.match(hook, /const clear = useCallback\(\(\) => box\.clear\(dialog, above\)/);
  assert.match(hook, /useContext\(AboveViews\)/);
  assert.match(read('outcome.ts'), /return pageFor\(mounted\(\), page, above\)/);
});

test('every dialog sends through the hook of its view, which gives the failure to the page once the dialog was left', () => {
  const n = (f: string, re: RegExp) => (read(f).match(re) ?? []).length;
  assert.equal(n('ItemDetail.tsx', /useDialog\(/g), 5);
  // match by hand’s dialog is one hook’s wherever a view opens it, and the
  // removal of a wrong file another’s
  assert.equal(n('MatchByHand.tsx', /useDialog\(/g), 2);
  // the seven dialogs outside the title's page: retry all, queue, a track's language, a key, a setting, clear, delete
  assert.equal(n('ProcessingView.tsx', /useDialog\(/g), 1);
  assert.equal(n('RulesView.tsx', /useDialog\(/g), 1);
  assert.equal(n('TrackLanguages.tsx', /useDialog\(/g), 1);
  assert.equal(n('SettingsView.tsx', /useDialog\(/g), 3);
  // no dialog keeps an outcome of its own any more: it would go with the dialog
  for (const f of ['ItemDetail.tsx', 'ProcessingView.tsx', 'RulesView.tsx', 'TrackLanguages.tsx', 'SettingsView.tsx', 'MatchByHand.tsx', 'MatchDialog.tsx', 'DescribeByHand.tsx', 'RemoveFileDialog.tsx']) {
    assert.equal(n(f, /useOutcome\(true\)/g), 0, f);
  }
  const hook = read('useOutcome.tsx');
  assert.match(hook, /if \(inDialog && problem\) holder\.current\?\.focus\(\)/);
  // the hook owns the busy flag and refuses a second send
  assert.match(hook, /box\.send\(/);
  assert.match(hook, /useSyncExternalStore\(box\.subscribe, \(\) => box\.busy, \(\) => box\.busy\)/);
  assert.match(read('outcome.ts'), /return r\.sent \? r\.value : false/);
});

test('a dismissed banner of a dialog gives the focus to the dialog’s first field, else the dialog', () => {
  const hook = read('useOutcome.tsx');
  assert.match(hook, /closest<HTMLElement>\('\[role="dialog"\]'\)/);
  assert.match(hook, /\(field \?\? dialog\)\.focus\(\)/);
  assert.match(hook, /onDismiss=\{dismiss\}/);
});
