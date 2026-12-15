// The views wired as src/lib/apps.ts sets them out: the parts that the
// tests of apps.ts can't reach, read from the source, so that a route, the
// redirect, the window's title or the sign-in's return taken out of the app
// fails here.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { REDIRECTS, VIEWS } from './lib/apps.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/App.tsx');
const layout = read('src/katalog/KatalogLayout.tsx');
const attention = read('src/katalog/NeedsAttention.tsx');
const processing = read('src/katalog/ProcessingView.tsx');

test('every view of the table has its route, in its app', () => {
  const [admin, catalog] = app.split(/\) : \(/);
  for (const v of VIEWS) {
    const routes = v.app === 'admin' ? admin : catalog;
    const route = v.path === '' ? /<Route index element=\{<CatalogList \/>\} \/>/ : new RegExp(`<Route\\s+path="${v.path}"`);
    assert.match(routes, route, `${v.app} ${v.name}`);
  }
  // catalog admin's own address opens on what needs attention
  assert.match(admin, /<Route index element=\{<OpensOnAttention \/>\} \/>/);
});

test('the side navigation and the window title come from the table', () => {
  assert.match(layout, /viewsOf\(app\)/);
  assert.match(layout, /document\.title = windowTitle\(app, /);
  assert.match(layout, /<AppLayout/);
  // no row of tabs for the views any more
  assert.doesNotMatch(layout, /<Tabs/);
});

test('scan leads to scans: the redirects are routes of catalog admin', () => {
  assert.deepEqual(REDIRECTS, { scan: 'scans' });
  assert.match(app, /Object\.entries\(REDIRECTS\)\.map\(\(\[from, to\]\) => <Route key=\{from\} path=\{from\} element=\{<Navigate to=\{`\/\$\{to\}`\} replace \/>\} \/>\)/);
});

test('signing in keeps the address: it goes as the state and is shown once back', () => {
  assert.match(app, /signinRedirect\(\{ state: returnTo\(BASE, window\.location\) \}\)/);
  const oidc = read('src/auth/oidc.ts');
  assert.match(oidc, /onSigninCallback: \(user\) => \{\s*window\.history\.replaceState\(null, '', afterSignIn\(BASE, user\?\.state\)\);/);
});

test('the top bar is the design system’s, with its user menu; the console’s own bar is gone', () => {
  assert.match(app, /<TopBar[\s\S]*product=\{PRODUCT\}[\s\S]*app=\{APPS\[APP\]\.name\}[\s\S]*userMenu=\{\s*<UserMenu/);
  assert.doesNotMatch(app, /sh__bar|ZaentrumLockup|<Badge/);
});

test('the side navigation’s count comes from attentionNav (its screen reader label), and is read again after a retry', () => {
  assert.match(layout, /\.\.\.\(v\.key === 'attention' \? attentionNav\(n\) : \{\}\)/);
  assert.doesNotMatch(layout, /label: `needs attention/);
  // the layout reads again when a view says so; needs attention and processing do after a retry
  assert.match(layout, /rereadCounts: reread/);
  assert.match(attention, /finally \{[^}]*rereadCounts\(\);/);
  assert.equal((processing.match(/rereadCounts\(\);/g) ?? []).length, 2);
});

test('needs attention: a retry is named after its row, the rules are a table, a failed read says so', () => {
  assert.match(attention, /aria-label=\{retryLabel\(r\)\}/);
  assert.match(attention, /columns=\{ruleCols\} rows=\{rows\}/);
  // every rule of the check is a row, a zero too: nothing is taken out between the function and the table
  assert.match(attention, /const rows = rules\.data \? ruleRows\(rules\.data\.summary\) : \[\];/);
  assert.doesNotMatch(attention, /kat__attention-rules|filter\(\(s\) => s\.titles > 0\)/);
  // a read that fails again says so over the rows read before; the error state only where there are none
  assert.match(attention, /failed\.error && failed\.data && <ReadFailed/);
  assert.match(attention, /\{failed\.error && !failed\.data \?/);
  assert.match(attention, /rules\.error && rules\.data && <ReadFailed/);
  assert.match(attention, /\{rules\.error && !rules\.data \?/);
  assert.match(attention, /title="no failed steps"/);
  assert.match(attention, /<Facts items=\{checkFacts\(/);
  assert.doesNotMatch(attention, /no error given|Checked \$\{/);
});

test('the top bar skips to the layout’s content, which is the one skip link, first; the search says when the portal can’t be read', () => {
  assert.match(app, /<TopBar[\s\S]*skipTo=\{CONTENT_ID\}/);
  assert.match(app, /message: searchMessage\(answer\)/);
  assert.match(layout, /<AppLayout[\s\S]*skipLink=\{false\}/);
  // both the layout's content and the page for non-administrators carry the target's id
  assert.match(layout, /<main className="kat" id=\{CONTENT_ID\}>/);
  assert.match(app, /<main className="sh__denied" id=\{CONTENT_ID\}>/);
});

test('the console draws no name and value of its own: the design system’s Facts, no hand-made list in its place', () => {
  assert.equal(existsSync(new URL('katalog/Facts.tsx', import.meta.url)), false);
  for (const f of ['ItemDetail', 'RulesView', 'NeedsAttention', 'SettingsView', 'useOutcome', 'StepTimeline']) {
    const src = read(`src/katalog/${f}.tsx`);
    assert.doesNotMatch(src, /from '\.\/Facts'/, f);
  }
  const item = read('src/katalog/ItemDetail.tsx');
  assert.doesNotMatch(item, /<dl|<dt>/);
  assert.match(item, /<Facts items=\{overviewFacts\(item\)\}/);
  // the worker's rules, too
  assert.match(read('src/katalog/RulesView.tsx'), /<Facts\s+className="kat__settings"/);
});

test('the rules table’s reason is in the row’s details, not drawn under the status; an empty list of titles is the table’s own empty row', () => {
  const rules = read('src/katalog/RulesView.tsx');
  assert.match(rules, /rowDetails=\{\(r\) => <RowDetails row=\{r\} \/>\}/);
  assert.match(rules, /hasRowDetails=\{\(r\) => rowDetails\(r\)\.length > 0\}/);
  assert.match(rules, /return s \? <Status \{\.\.\.s\} \/> : null;/);
  assert.doesNotMatch(rules, /kat__status|kat__disclosure|kat__rowdetails/);
  assert.doesNotMatch(read('src/katalog/katalog.css'), /kat__status|kat__disclosure|kat__rowdetails/);
  const list = read('src/katalog/CatalogList.tsx');
  assert.match(list, /<Table\s+columns=\{columns\}\s+rows=\{data\?\.items \?\? \[\]\}[\s\S]*empty=\{/);
  assert.doesNotMatch(list, /empty state alone/);
});

test('a retry is a status from the fixed list and a time of its own; the overall status holds no count', () => {
  const view = read('src/katalog/ProcessingView.tsx');
  assert.match(view, /<Status \{\.\.\.retryTerm\(r, maxAttempts, now\)\} \/>/);
  assert.match(view, /id: 'nextRetryAt', header: 'next try', importance: 'low', cell: \(r\) => <Time iso=\{r\.nextRetryAt\} \/>/);
  // the two time columns are dates through fmtTime, kept to two lines (date, time) by Time
  assert.match(view, /id: 'failedAt', header: 'failed', importance: 'medium', cell: \(r\) => <Time iso=\{r\.failedAt\} \/>/);
  assert.match(read('src/katalog/Time.tsx'), /fmtTime\(iso\)\.split\(', '\)/);
  // the retry column's key is declared on the row type, as needs attention does, not cast
  assert.match(view, /id: 'retry', header: 'retry'/);
  assert.match(view, /nextRetryAt: string \| null;\s*\/\/[^\n]*\n\s*retry\?: undefined;/);
  assert.doesNotMatch(view, /as keyof/);
  const steps = read('src/katalog/StepTimeline.tsx');
  assert.match(steps, /\{ name: 'retry', value: <Status \{\.\.\.retryTerm\(s, max, now\)\} \/> \}/);
  assert.match(steps, /\{ name: 'next try', value: s\.nextRetryAt \? fmtTime\(s\.nextRetryAt\) : null \}/);
  assert.doesNotMatch(steps, /retryState|retry \$\{/);
  const item = read('src/katalog/ItemDetail.tsx');
  assert.match(item, /<Status state=\{statusState\(item\.overallStatus\.overallStatus\)\} text=\{item\.overallStatus\.overallStatus\} \/>/);
  assert.match(item, /name: 'steps done', value: `\$\{steps\.doneCount \?\? 0\} of \$\{steps\.totalSteps \?\? 0\}`/);
});

test('one word for the retry: "retry" for the status, "next try" for the time, in every view and the README', () => {
  assert.match(processing, /header: 'retry'/);
  assert.match(processing, /header: 'next try'/);
  assert.match(attention, /header: 'next try'/);
  assert.match(read('src/katalog/StepTimeline.tsx'), /name: 'next try'/);
  for (const [name, src] of [['processing', processing], ['attention', attention], ['steps', read('src/katalog/StepTimeline.tsx')], ['README', read('README.md')]] as const) {
    assert.doesNotMatch(src, /next retry|Next Retry/, name);
  }
  // a class with no rule in the stylesheet is dead
  assert.doesNotMatch(read('src/katalog/StepTimeline.tsx'), /kat__step-retry/);
});

test('the launchpad answer starts as not read (undefined), so nothing is said while it is read; null is a failed read', () => {
  assert.match(app, /useState<Launchpad \| null \| undefined>\(undefined\)/);
});

test('a step that has not failed has no retry facts; a failed one has them', () => {
  const steps = read('src/katalog/StepTimeline.tsx');
  assert.match(steps, /\.\.\.\(s\.status === 'failed'\s*\?\s*\[\s*\{ name: 'retry'/);
});

test('the titles list tells a filter that matches nothing from a catalog with no titles, in that order', () => {
  const list = read('src/katalog/CatalogList.tsx');
  assert.match(list, /empty=\{\s*filtered\(filter\) \? \(\s*<EmptyState[^>]*illustration="search"[\s\S]*?title="no matches"[\s\S]*?\) : \(\s*<EmptyState[^>]*illustration="empty"[\s\S]*?title="no titles yet"/);
});

test('the overview has the steps done as a fact, where the steps are known', () => {
  const item = read('src/katalog/ItemDetail.tsx');
  assert.match(item, /const steps = item\.overallStatus\?\.overallStatus \? item\.overallStatus : null;/);
  assert.match(item, /\.\.\.\(steps \? \[\{ name: 'steps done', value: `\$\{steps\.doneCount \?\? 0\} of \$\{steps\.totalSteps \?\? 0\}` \}\] : \[\]\),/);
});

test('every line of a row\'s details shows its text and its technical part, each where it has one', () => {
  const rules = read('src/katalog/RulesView.tsx');
  assert.match(
    rules,
    /const items = rowDetails\(row\)\.map\(\(l, i\) => \(\{\s*id: `\$\{l\.label\}\/\$\{i\}`,\s*name: l\.label,\s*value: \(\s*<span className="kat__detail-value">\s*\{l\.text && <span>\{l\.text\}<\/span>\}\s*\{l\.detail && <code>\{l\.detail\}<\/code>\}\s*<\/span>\s*\),\s*\}\)\);/,
  );
});
