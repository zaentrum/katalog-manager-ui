// The views wired as src/lib/apps.ts sets them out: the parts that the
// tests of apps.ts can't reach, read from the source, so that a route, the
// redirect, the window's title or the sign-in's return taken out of the app
// fails here.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { REDIRECTS, VIEWS } from './lib/apps.ts';
import { TRACK_WORDS } from './katalog/words.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/App.tsx');
const layout = read('src/katalog/KatalogLayout.tsx');
const attention = read('src/katalog/NeedsAttention.tsx');
const processing = read('src/katalog/ProcessingView.tsx');

test('every view of the table has its route, in its app', () => {
  const [admin, catalog] = app.split(/\) : \(/);
  for (const v of VIEWS) {
    const routes = v.app === 'admin' ? admin : catalog;
    assert.match(routes, new RegExp(`<Route\\s+(key="[^"]*"\\s+)?path="${v.path}"`), `${v.app} ${v.name}`);
  }
  // the catalog's own address leads to a view
  assert.match(catalog, /<Route index element=\{<ToList \/>\} \/>/);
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
  // after a retry of one step, of every one, and where the retry of every one was done in a view entered again
  assert.equal((processing.match(/rereadCounts\(\);/g) ?? []).length, 3);
});

test('needs attention: a row’s menu is named after its row, the rules are a table, a failed read says so', () => {
  assert.match(read('src/katalog/FailedSteps.tsx'), /label=\{actionsFor\(failedRowName\(r\)\)\}/);
  assert.match(attention, /<FailedStepsTable/);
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
  assert.match(attention, /<CheckFacts items=\{checkFactsNow\(/);
  assert.doesNotMatch(attention, /Checking the titles/);
  assert.doesNotMatch(attention, /no error given|Checked \$\{/);
});

test('the top bar skips to the layout’s content, which is the one skip link, first; the search says when the portal can’t be read', () => {
  assert.match(app, /<TopBar[\s\S]*skipTo=\{CONTENT_ID\}/);
  assert.match(app, /message: searchMessage\(answer\)/);
  assert.match(layout, /<AppLayout[\s\S]*skipLink=\{false\}/);
  // both the layout's content and the page for non-administrators carry the target's id
  assert.match(layout, /<main className="kat" id=\{CONTENT_ID\} tabIndex=\{-1\}>/);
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
  assert.match(item, /<Facts items=\{overviewFacts\(item, storage\)\}/);
  // the worker's rules, too
  assert.match(read('src/katalog/RulesView.tsx'), /<Facts\s+className="kat__settings"/);
});

test('the rules tab’s skip link is the design system’s component, comes before the check and the filters, says its words from the word list and leads to the titles’ box', () => {
  const rules = read('src/katalog/RulesView.tsx');
  assert.match(rules, /\{head\}\s*\{\/\*[^]*?\*\/\}\s*<SkipLink to=\{TITLES_ID\}>\{ROW_WORDS\.skipToTitles\}<\/SkipLink>\s*<CheckLine/);
  assert.match(rules, /import \{[^}]*\bSkipLink\b[^}]*\} from '@nalet\/design-system'/);
  assert.match(rules, /<div className="kat__scrollbox" id=\{TITLES_ID\}>/);
});

test('the rules table’s reason is in the row’s details, not drawn under the status; an empty list of titles is the table’s own empty row', () => {
  const rules = read('src/katalog/RulesView.tsx');
  assert.match(rules, /rowDetails=\{\(r\) => <RowDetails row=\{r\} \/>\}/);
  assert.match(rules, /hasRowDetails=\{\(r\) => rowDetails\(r\)\.length > 0\}/);
  assert.match(rules, /return s \? <Status \{\.\.\.s\} \/> : null;/);
  assert.doesNotMatch(rules, /kat__status|kat__disclosure|kat__rowdetails/);
  assert.doesNotMatch(read('src/katalog/katalog.css'), /kat__status|kat__disclosure|kat__rowdetails/);
  const list = read('src/katalog/CatalogList.tsx');
  assert.match(list, /<DataTable\s+columns=\{columns\}\s+rows=\{\[\.\.\.of\]\}[\s\S]*popinBelow=\{popin\}[\s\S]*empty=\{/);
  assert.match(list, /const popin = gaps \? SERIES_GAPS_POPIN : TITLES_POPIN;/);
  assert.doesNotMatch(list, /empty state alone/);
});

test('a retry is a status from the fixed list and a time of its own; the overall status holds no count', () => {
  // the failed steps are one table, in processing and in needs attention
  assert.match(read('src/katalog/ProcessingView.tsx'), /<FailedStepsTable/);
  const view = read('src/katalog/FailedSteps.tsx');
  assert.match(view, /<Status \{\.\.\.retryTerm\(r, maxAttempts, now\)\} \/>/);
  // the two time columns are the design system's date cell
  assert.match(view, /id: 'nextRetryAt', header: 'next try', importance: 'low', cell: \(r\) => <DateCell value=\{r\.nextRetryAt\} \/>/);
  assert.match(view, /id: 'failedAt', header: 'failed', importance: 'medium', cell: \(r\) => <DateCell value=\{r\.failedAt\} \/>/);
  // the retry column's key is declared on the row type, as needs attention does, not cast
  assert.match(view, /id: 'retry', header: 'retry'/);
  assert.match(view, /nextRetryAt: string \| null;\s*\/\/[^\n]*\n\s*retry\?: undefined;/);
  assert.doesNotMatch(view, /as keyof/);
  const steps = read('src/katalog/StepTimeline.tsx');
  assert.match(steps, /\{ name: 'retry', value: <Status \{\.\.\.retryTerm\(s, max, now\)\} \/> \}/);
  assert.match(steps, /\{ name: 'next try', value: s\.nextRetryAt \? fmtTime\(s\.nextRetryAt\) : null \}/);
  assert.doesNotMatch(steps, /retryState|retry \$\{/);
  const item = read('src/katalog/ItemDetail.tsx');
  assert.match(item, /<Status state=\{statusState\(overall\)\} text=\{episodeStateText\(overall\)\} \/>/);
  assert.match(item, /const overall = item\.overallStatus\?\.overallStatus;/);
  assert.match(item, /name: 'steps done', value: `\$\{fmtCount\(steps\.doneCount \?\? 0\)\} of \$\{fmtCount\(steps\.totalSteps \?\? 0\)\}`/);
});

test('one word for the retry: "retry" for the status, "next try" for the time, in every view and the README', () => {
  const failedSteps = read('src/katalog/FailedSteps.tsx');
  assert.match(failedSteps, /header: 'retry'/);
  assert.match(failedSteps, /header: 'next try'/);
  assert.match(read('src/katalog/StepTimeline.tsx'), /name: 'next try'/);
  for (const [name, src] of [['processing', processing], ['attention', attention], ['failed steps', failedSteps], ['steps', read('src/katalog/StepTimeline.tsx')], ['README', read('README.md')]] as const) {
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
  assert.match(list, /const filtering = filtered\(filter\);/);
  assert.match(list, /const empty = filtering \? \(\s*<EmptyState[^>]*illustration="search"[\s\S]*?title=\{W\.noMatches\}[\s\S]*?\) : \(\s*<EmptyState[^>]*illustration="empty"[\s\S]*?title=\{words\.none\}/);
  // and only for the rows of the list asked for
  assert.match(list, /const nothing = !loading && current && paged\.read && rows\.length === 0/);
});

test('the overview has the steps done as a fact, where the steps are known', () => {
  const item = read('src/katalog/ItemDetail.tsx');
  assert.match(item, /const steps = item\.overallStatus\?\.overallStatus \? item\.overallStatus : null;/);
  assert.match(item, /\.\.\.\(steps \? \[\{ name: 'steps done', value: `\$\{fmtCount\(steps\.doneCount \?\? 0\)\} of \$\{fmtCount\(steps\.totalSteps \?\? 0\)\}` \}\] : \[\]\),/);
});

test('every line of a row\'s details shows its text and its technical part, each where it has one', () => {
  const rules = read('src/katalog/RulesView.tsx');
  assert.match(
    rules,
    /const items = rowDetails\(row\)\.map\(\(l, i\) => \(\{\s*id: `\$\{l\.label\}\/\$\{i\}`,\s*name: l\.label,\s*value: \(\s*<span className="kat__detail-value">\s*\{l\.text && <span>\{l\.text\}<\/span>\}\s*\{l\.detail && <code>\{l\.detail\}<\/code>\}\s*<\/span>\s*\),\s*\}\)\);/,
  );
});

test('every count a view writes goes through fmtCount: no bare length, total or count field in a view', () => {
  const all = readdirSync(new URL('katalog/', import.meta.url));
  const views = all.filter((f) => f.endsWith('.tsx'));
  assert.ok(views.length >= 10, 'the views are found');
  // the files that make the facts and the words a view shows read the same way
  const makers = ['processing.ts', 'reencode.ts', 'compliance.ts', 'attention.ts', 'people.ts', 'catalog.ts', 'deletion.ts', 'settings.ts'].filter((f) => all.includes(f));
  assert.ok(makers.length >= 5, 'the fact makers are found');
  // a field that holds a count, written where a view draws it (or a fact maker writes it); a bare
  // failures or maxAttempts is a count too, so `${failures} of ${max}` is seen
  const COUNT_FIELD =
    /\b\w+\.(filesSeen|itemsInserted|itemsUpdated|attempts|episodeCount|doneCount|totalSteps|runtimeMin|reencoded|busy|notSent|retried|failedTotal)\b|\$\{(failures|maxAttempts)\}/;
  for (const f of [...views, ...makers]) {
    const lines = read(`src/katalog/${f}`).split('\n');
    lines.forEach((line, i) => {
      const where = `${f}:${i + 1}`;
      // `{x.length}` and `${x.length}` print the length as it is
      assert.doesNotMatch(line, /\.length\}/, where);
      assert.doesNotMatch(line, /\{total\}/, where);
      // a count field drawn in a cell or a template is wrapped
      if (/(render|cell):|\$\{|value:/.test(line) && COUNT_FIELD.test(line)) {
        // (a tab's label writes its count through tabParts, which tabs.test.ts holds)
        assert.match(line, /fmtCount\(|attemptsText\(|<NumberCell |<TabLabel /, where);
      }
      // a count made a string as it is: String(r.reencoded), String(n)
      if (/value:/.test(line)) assert.doesNotMatch(line, /\bString\(/, where);
    });
  }
  // the places that write one outside a view
  assert.match(read('src/lib/apps.ts'), /needs attention, \$\{fmtCount\(n\)\}/);
  assert.match(read('src/katalog/deletion.ts'), /\$\{fmtCount\(n\)\}/);
  // each count the review found bare is wrapped
  assert.match(read('src/katalog/ScanView.tsx'), /<NumberCell value=\{r\.filesSeen\} \/>[\s\S]*<NumberCell value=\{r\.itemsInserted\} \/>[\s\S]*<NumberCell value=\{r\.itemsUpdated\} \/>/);
  // the lists read a page at a time write theirs in one place
  for (const view of ['CatalogList', 'ScanView']) {
    assert.match(read(`src/katalog/${view}.tsx`), /const \{ count, footer \} = listNumbers\(paged, \{ current, (older|older: false), filtering \}\);[\s\S]*resultCount=\{count\}/, view);
  }
  assert.match(read('src/katalog/lists.ts'), /`\$\{fmtCount\(total\)\} of \$\{fmtCount\(all\)\}` : fmtCount\(total\)/);
  assert.match(read('src/katalog/lists.ts'), /count: current && paged\.read \? listCount\(matching, all, filtering\) : undefined/);
  // the retry-all dialog's count is a fact, through fmtCount
  assert.match(processing, /<Facts items=\{retryAllDialogFacts\(total, step \|\| null\)\}/);
  assert.match(read('src/katalog/processing.ts'), /\{ name: 'failed steps', value: fmtCount\(failed\) \}/);
});

test('the step counts, one count per cell, are the design system’s number cell: a zero is a count like any other', () => {
  assert.match(processing, /const num = \(n: number\) => <NumberCell value=\{n\} \/>;/);
  assert.match(processing, /<NumberCell value=\{r\.failed\} className=\{r\.failed \? 'kat__err-num' : undefined\} \/>/);
  assert.doesNotMatch(processing, /kat__muted">0</);
});

test('a count in a table cell is a number cell: a zero shows 0, an unknown count passes through to the cell’s dash', () => {
  const cells: [string, RegExp][] = [
    ['ActivityView.tsx', /header: 'tries'.*cell: \(r\) => <NumberCell value=\{r\.attempts\} \/>/],
    ['RulesView.tsx', /id: 'titles', header: 'titles'.*cell: \(s\) => <NumberCell value=\{s\.titles\} \/>/],
    ['NeedsAttention.tsx', /key: 'titles', header: 'titles'.*render: \(r\) => <NumberCell value=\{r\.titles\} \/>/],
    ['PersonDetail.tsx', /id: 'episodeCount'.*cell: \(r\) => <NumberCell value=\{r\.episodeCount\} \/>/],
    ['ItemDetail.tsx', /key: 'episodeCount'.*render: \(r\) => <NumberCell value=\{r\.episodeCount\} \/>/],
  ];
  for (const [file, re] of cells) {
    const src = read(`src/katalog/${file}`);
    assert.match(src, re, file);
    // no zero is made up in front of a count, and no zero is drawn muted
    assert.doesNotMatch(src, /NumberCell value=\{[^}]*\?\? 0/, file);
  }
  assert.doesNotMatch(read('src/katalog/RulesView.tsx'), /kat__muted">0</);
});

test('a link in a data table’s cell takes the system’s link rule: no class of ours, no rule of ours on it', () => {
  // the system's rule reaches a plain anchor in a data table's cell; a class of ours would override its colours and its underline
  for (const [file, re] of [
    // (both classes say where a title breaks, neither how a link looks)
    ['CatalogList.tsx', /<Link className=\{gaps \? wordsClass\(r\.title\) : 'kat__break'\} to=\{`\/item\/\$\{r\.id\}`\}/],
    ['MissingView.tsx', /<Link className=\{wordsClass\(r\.series\.title\)\} to=\{missingHref\(r\)\}/],
    ['FailedSteps.tsx', /<a className="kat__break" href=\{catalogItemHref\(BASE_NOSLASH, r\.itemId\)\}/],
    ['RulesView.tsx', /<a className="kat__cell-title" href=\{catalogItemHref\(BASE_NOSLASH, r\.itemId\)\}/],
    ['PersonDetail.tsx', /<Link className="kat__break" to=\{`\/item\/\$\{r\.series\.id\}`\}/],
  ] as [string, RegExp][]) {
    const src = read(`src/katalog/${file}`);
    assert.match(src, re, file);
    for (const m of src.matchAll(/className="kat__rowlink[^"]*"/g)) assert.fail(`${file}: ${m[0]} is in a data table's cell`);
  }
  // nor does a link in a cell of the older table: the same rule of the system reaches it
  for (const file of ['NeedsAttention.tsx', 'ItemDetail.tsx']) {
    assert.doesNotMatch(read(`src/katalog/${file}`), /className="kat__rowlink/, file);
  }
  assert.match(read('src/katalog/NeedsAttention.tsx'), /<Link to="\/rules" state=\{rulesHandOver\(r\.rule\)\}>/);
  assert.match(read('src/katalog/ItemDetail.tsx'), /<Link to=\{`\/person\/\$\{r\.person\.id\}`\} state=\{\{ \.\.\.onward, from \}\}>/);
});

test('a link outside a table’s cell takes the system’s look: the class nc-link or TextLink, and no colour, underline or focus ring of ours', () => {
  const links: [string, RegExp][] = [
    ['src/katalog/NeedsAttention.tsx', /<Link className="nc-link kat__more-link" to="\/processing">/],
    ['src/katalog/NeedsAttention.tsx', /<Link className="nc-link kat__more-link" to="\/rules">/],
    ['src/katalog/CatalogList.tsx', /<TextLink className="kat__more-link" href=\{adminViewHref\(BASE_NOSLASH, 'scans'\)\}>/],
    ['src/App.tsx', /<TextLink className="sh__denied-link" href=\{PORTAL_HOME\}>/],
  ];
  for (const [file, re] of links) assert.match(read(file), re, file);
  // the stylesheets keep a link's place and type, never its look
  for (const file of ['src/katalog/katalog.css', 'src/shell.css']) {
    const css = read(file);
    assert.doesNotMatch(css, /kat__rowlink/, file);
    for (const m of css.matchAll(/(?:\.kat__more-link|\.sh__denied-link)[^{]*\{([^}]*)\}/g)) {
      assert.doesNotMatch(m[1], /\b(color|text-decoration|outline)\b/, `${file}: ${m[0]}`);
    }
  }
});

test('a header of two words that sets its column’s width may wrap: the titles list’s has original and the tracks’ title tag', () => {
  assert.match(read('src/katalog/CatalogList.tsx'), /header: W\.hasOriginal,\s*wrapHeader: true,/);
  assert.match(read('src/katalog/TrackLanguages.tsx'), /header: 'title tag', wrapHeader: true,/);
  // and no column of ours takes the rule of the table's header away from the system
  assert.doesNotMatch(read('src/katalog/katalog.css'), /\.kat__results \.nc-dt__th \{/);
});

test('the tabs of a title are lower case in the source; a tab that lists rows has its count beside its name, through fmtCount', () => {
  const item = read('src/katalog/ItemDetail.tsx');
  const tabs = item.slice(item.indexOf('const TABS = ['), item.indexOf('const tab = tabOf'));
  for (const m of tabs.matchAll(/label: '([^']*)'/g)) assert.doesNotMatch(m[1], /[A-Z\d()]/, m[1]);
  // the tabs that read their rows when opened take the server's count
  // a series has no tab episodes: its seasons stand on its page
  assert.doesNotMatch(tabs, /episodes/);
  assert.match(tabs, /<TabLabel tab="tracks" count=\{item\.trackCount\} \/>/);
  // each counted tab is its name and its count, in one element
  for (const [tab, rows] of [['steps', 'processingSteps'], ['assets', 'assets'], ['media', 'segments'], ['chapters', 'chapters'], ['trailers', 'trailerLinks'], ['cast', 'people']]) {
    assert.match(tabs, new RegExp(`<TabLabel tab="${tab}" rows=\\{item\\.${rows}\\} />`), tab);
  }
  // the count above the table is gone: the tab says it
  assert.doesNotMatch(item, /TabCount/);
  assert.match(read('src/katalog/tabs.ts'), /fmtCount\(n, lang\)/);
  assert.match(read('src/katalog/TabLabel.tsx'), /tabParts\(tab, rows \? rows\.length : count\)/);
  assert.match(read('src/katalog/PersonDetail.tsx'), /<TabLabel tab="credits" rows=\{credits\.data\?\.person\?\.credits\} \/>/);
});

test('a scan’s started time is the design system’s date cell, its status goes through the scan list', () => {
  const scan = read('src/katalog/ScanView.tsx');
  assert.match(scan, /cell: \(r\) => <DateCell value=\{r\.startedAt\} \/>/);
  assert.match(scan, /text=\{scanStatusText\(r\.status\)\}/);
});

test('the language dialog says that a set language reaches the package after a re-encode, in the console’s words', () => {
  const dialog = read('src/katalog/TrackLanguages.tsx');
  assert.match(dialog, /\{ name: TRACK_WORDS\.appliedToPackage, value: TRACK_WORDS\.afterReencode \}/);
  assert.deepEqual([TRACK_WORDS.appliedToPackage, TRACK_WORDS.afterReencode], ['applied to package', 'after re-encode']);
  // no hint sentence on the code field, its label from the word list
  assert.doesNotMatch(dialog, /hint=/);
  assert.match(dialog, /<Field label=\{TRACK_WORDS\.codeLabel\}/);
});
