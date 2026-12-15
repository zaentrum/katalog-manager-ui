// The views wired as src/lib/apps.ts sets them out: the parts that the
// tests of apps.ts can't reach, read from the source, so that a route, the
// redirect, the window's title or the sign-in's return taken out of the app
// fails here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  assert.match(attention, /<Facts facts=\{checkFacts\(/);
  assert.doesNotMatch(attention, /no error given|Checked \$\{/);
});
