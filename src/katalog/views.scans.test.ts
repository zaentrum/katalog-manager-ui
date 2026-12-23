import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, mock, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// K.C21: the view scans, driven against the harness's stand-in.

let server: Awaited<ReturnType<typeof standIn>>;
let older: Awaited<ReturnType<typeof standIn>>;
let empty: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  [server, older, empty] = await Promise.all([standIn(), standIn('old'), standIn('empty')]);
});
after(() => {
  server.stop();
  older.stop();
  empty.stop();
});
// the 10 s re-read comes only when a test says so: a slow run adds no read
// of its own to what a test counts
beforeEach(() => mock.timers.enable({ apis: ['setInterval'] }));
afterEach(() => mock.timers.reset());

const PATH = '/katalog-manage/scans';
const SCANS = /query Scans\b/;
const JOBS = /query ScanJobs\b/;
const rows = (c: Console) => c.all('table[aria-label="scans"] tbody tr[data-nc-item]');
const cells = (c: Console, row: number) => Array.from(rows(c)[row].children).map((td) => c.text(td as Element));
const columns = (c: Console) => c.all('table[aria-label="scans"] thead th').map((th) => c.text(th));
const count = (c: Console) => c.text(c.find('.nc-filterbar__count'));
const footer = (c: Console) => c.text(c.find('.kat__more span'));
const facets = (c: Console) => c.all('.nc-filterbar__facet-label').map((l) => c.text(l));
const facet = (c: Console, name: string) =>
  c.all('.nc-filterbar__facet').find((f) => c.text(f.querySelector('.nc-filterbar__facet-label')) === name)?.querySelector('select') as unknown as HTMLInputElement;
const header = (c: Console, name: string) => c.all('table[aria-label="scans"] thead button').find((b) => c.text(b) === name);
const address = () => window.location.search;
const last = (c: Console) => c.requests(SCANS).at(-1)!.variables;
const total = async () => ((await server.answer({ query: 'query Scans { scans(first: 1) { total } }', variables: {} })).data as { scans: { total: number } }).scans.total;

async function open(path = PATH, answer: (a: Asked) => Answered | Promise<Answered> = server.answer, at?: { box?: number }) {
  const c = await openConsole(path, answer, at);
  await c.until(() => rows(c).length, 'the rows');
  return c;
}

test('K.C21: every scan, 50 rows and the count of all that match, then show 50 more after the cursor', async () => {
  const all = await total();
  assert.ok(all > 100, 'the stand-in holds more than two pages');
  const c = await open();
  assert.equal(rows(c).length, 50);
  await c.until(() => count(c) === String(all), 'the count of all');
  assert.equal(footer(c), `50 of ${all}`);
  await c.click(c.button('show 50 more'));
  await c.until(() => rows(c).length === 100, 'the next page');
  assert.equal(footer(c), `100 of ${all}`);
  assert.equal(typeof last(c).after, 'string');
  assert.equal(address(), '');
  assert.equal(c.requests(JOBS).length, 0, 'the old list is not read');
  await c.close();
});

test('K.C21: the columns when, library, started by, state, added, changed, gone, passed over and took', async () => {
  const c = await open();
  await c.until(() => facets(c).includes('library'), 'the libraries');
  assert.equal(c.text(c.find('h2')), 'scans');
  assert.deepEqual(columns(c), ['when', 'library', 'started by', 'state', 'added', 'changed', 'gone', 'passed over', 'took']);
  assert.ok(rows(c)[0].querySelector('time'), 'when is the date cell');
  assert.deepEqual(cells(c, 0).slice(1), ['Movies', 'the schedule', 'running', '3', '0', '0', '12', '—']);
  assert.deepEqual(cells(c, 2).slice(1), ['Movies', 'the catalog, after it started', 'done', '123,456', '654,321', '98,765', '1,234,567', '1234 min']);
  // a failed scan says why in a line under its state, the others nothing
  assert.deepEqual(cells(c, 1).slice(1, 4), ['Shows', 'demo admin', 'error: failedreading /library/shows: permission denied']);
  assert.equal(c.text(rows(c)[1].querySelector('.kat__line')), 'reading /library/shows: permission denied');
  assert.equal(rows(c)[0].querySelector('.kat__line'), null);
  await c.close();
});

test('K.C21: the filters library, started by, state and changes are in the address, replaced, and clear all keeps the sort', async () => {
  const c = await open();
  await c.until(() => facet(c, 'library'), 'the library filter');
  assert.deepEqual(facets(c), ['library', 'started by', 'state', 'changes']);
  const entries = window.history.length;
  await c.click(header(c, 'took'));
  await c.until(() => address() === '?sort=took', 'sorted by took');
  await c.type(facet(c, 'library'), 'shows');
  await c.type(facet(c, 'started by'), 'admin');
  await c.type(facet(c, 'state'), 'failed');
  await c.type(facet(c, 'changes'), '');
  await c.until(() => last(c).state === 'FAILED' && rows(c).length === 1, 'the failed scan of the shows');
  assert.deepEqual([last(c).library, last(c).by, last(c).changes, last(c).after], ['shows', 'ADMIN', null, null]);
  assert.equal(address(), '?library=shows&by=admin&state=failed&sort=took');
  const all = await total();
  await c.until(() => count(c) === `1 of ${all}`, 'how many of all');
  await c.click(c.button('clear all'));
  await c.until(() => last(c).state === null && rows(c).length === 50, 'every scan again');
  assert.equal(address(), '?sort=took');
  assert.equal(window.history.length, entries);
  await c.close();
});

test('K.C21: with changes keeps the scans that added, changed, lost or passed over a file', async () => {
  const c = await open(`${PATH}?changes=1`);
  assert.equal(last(c).changes, true);
  assert.equal(facet(c, 'changes').value, '1');
  for (const row of rows(c)) {
    const counts = Array.from(row.children).slice(4, 8).map((td) => c.text(td as Element));
    assert.ok(counts.some((n) => n !== '0'), counts.join());
  }
  await c.close();
});

test('K.C21: a shared link with filters and a sort asks for exactly that list, at once', async () => {
  const c = await open(`${PATH}?library=movies&by=schedule&state=done&sort=passed&dir=asc`);
  assert.equal(c.requests(SCANS).length, 1, 'no read without them first');
  const v = last(c);
  assert.deepEqual([v.library, v.by, v.state, v.changes, v.sort, v.descending], ['movies', 'SCHEDULE', 'DONE', null, 'PASSED', false]);
  await c.until(() => facet(c, 'library')?.value === 'movies', 'the filter');
  assert.equal(c.find('table[aria-label="scans"] th[aria-sort]')?.getAttribute('aria-sort'), 'ascending');
  await c.close();
});

test('K.C21: an unknown value in the address is ignored: every scan, no error', async () => {
  const c = await open(`${PATH}?library=nowhere&by=x&state=x&changes=x&sort=x&dir=x`);
  const v = last(c);
  assert.deepEqual([v.library, v.by, v.state, v.changes, v.sort, v.descending], [null, null, null, null, 'WHEN', true]);
  assert.equal((c.button('clear all') as HTMLButtonElement).disabled, true);
  await c.until(() => address() === '', 'the library the catalog doesn’t have leaves the address');
  await c.close();
});

test('K.C21: a header sorts on the server, the most first, and reads from the top', async () => {
  const c = await open();
  await c.click(c.button('show 50 more'));
  await c.until(() => rows(c).length === 100);
  for (const [name, sort] of [['added', 'ADDED'], ['changed', 'CHANGED'], ['gone', 'GONE'], ['passed over', 'PASSED'], ['took', 'TOOK']]) {
    await c.click(header(c, name));
    await c.until(() => last(c).sort === sort && rows(c).length === 50, name);
    assert.deepEqual([last(c).descending, last(c).after], [true, null], name);
  }
  assert.equal(header(c, 'library'), undefined);
  assert.equal(header(c, 'state'), undefined);
  await c.click(header(c, 'when'));
  await c.until(() => last(c).sort === 'WHEN' && address() === '', 'the newest first again');
  await c.click(header(c, 'when'));
  await c.until(() => address() === '?dir=asc', 'the oldest first');
  await c.close();
});

test('K.C21: while columns are folded, the sort is picked beside the toolbar', async () => {
  const wide = await open(PATH, server.answer, { box: 900 });
  // a boolean, not the element: a failure that prints an element takes minutes
  assert.ok(!wide.find('.kat__sort'));
  await wide.close();
  const c = await open(PATH, server.answer, { box: 390 });
  const pick = c.find('.kat__sort select') as unknown as HTMLInputElement;
  assert.ok(pick, 'the sort select');
  assert.deepEqual(
    Array.from(pick.querySelectorAll('option')).map((o) => c.text(o)),
    ['when', 'added', 'changed', 'gone', 'passed over', 'took'],
  );
  await c.type(pick, 'gone');
  await c.until(() => last(c).sort === 'GONE', 'sorted by gone');
  assert.equal(address(), '?sort=gone');
  await c.close();
});

test('K.C21: a box too narrow for three columns folds library and state under the date', async () => {
  const c = await open(PATH, server.answer, { box: 260 });
  assert.deepEqual(columns(c), ['when']);
  assert.match(c.text(rows(c)[0]), /Movies.*running/);
  await c.close();
  // a 320 px phone's box keeps the three
  const wider = await open(PATH, server.answer, { box: 278 });
  assert.deepEqual(columns(wider), ['when', 'library', 'state']);
  await wider.close();
});

test('K.C21: scans that match no filter offer to clear them', async () => {
  const c = await openConsole(`${PATH}?library=movies&state=failed`, server.answer);
  await c.until(() => c.text().includes('no matches'), 'the empty result');
  await c.click(c.button('clear filters'));
  await c.until(() => rows(c).length === 50, 'every scan');
  assert.equal(address(), '');
  await c.close();
});

test('K.C21: no scans yet, with scan now', async () => {
  const c = await openConsole(PATH, empty.answer);
  await c.until(() => c.text().includes('no scans yet'), 'the empty state');
  assert.ok(c.button('scan now', c.find('.nc-empty')!), 'scan now in the empty state');
  await c.close();
});

test('K.C21: a list that can’t be read says so, and try again reads it', async () => {
  let down = true;
  const c = await openConsole(PATH, (a) => (down && SCANS.test(a.query) ? { status: 502 } : server.answer(a)));
  await c.until(() => c.text().includes('couldn’t load the scans'), 'the failure');
  assert.equal(c.requests(JOBS).length, 0, 'a failure is not an older server');
  down = false;
  await c.click(c.button('try again'));
  await c.until(() => rows(c).length === 50, 'the rows');
  await c.close();
});

test('K.C21: a link that names a library, while the libraries can’t be read, says so and asks no scans', async () => {
  let down = true;
  const c = await openConsole(`${PATH}?library=shows`, (a) => (down && /libraries \{ id name \}/.test(a.query) ? { status: 502 } : server.answer(a)));
  await c.until(() => c.text().includes('couldn’t load the scans'), 'the failure');
  assert.equal(c.requests(SCANS).length, 0);
  down = false;
  await c.click(c.button('try again'));
  await c.until(() => rows(c).length, 'the rows');
  assert.equal(last(c).library, 'shows');
  await c.close();
});

test('K.C21: a next page the server refuses the cursor of reads the list from the top again', async () => {
  const refused = { errors: [{ message: 'after is a cursor of another order', extensions: { code: 'BAD_CURSOR' } }] };
  const c = await open(PATH, (a) => (SCANS.test(a.query) && a.variables.after ? refused : server.answer(a)));
  const reads = c.requests(SCANS).length;
  await c.click(c.button('show 50 more'));
  await c.until(() => c.requests(SCANS).slice(reads).some((a) => !a.variables.after), 'read from the top');
  await c.until(() => rows(c).length === 50, 'the first page');
  assert.ok(!c.text().includes('couldn’t'));
  await c.close();
});

test('K.C21: against a katalog-manager without scans, the newest scan jobs with their counts, without filters or a sort', async () => {
  const c = await open(PATH, older.answer);
  assert.deepEqual(columns(c), ['when', 'state', 'files', 'inserted', 'updated']);
  assert.ok(!c.find('.nc-filterbar'));
  assert.ok(!c.find('table[aria-label="scans"] th[aria-sort]'));
  assert.equal(c.all('table[aria-label="scans"] thead button').length, 0);
  assert.equal(footer(c), '5 of 5');
  assert.deepEqual(cells(c, 1).slice(1), ['error: failedreading /library/shows: permission denied', '98,765', '0', '0']);
  await c.close();
  // no sort select either, where the columns fold
  const narrow = await open(`${PATH}?sort=took&state=done`, older.answer, { box: 390 });
  assert.ok(!narrow.find('.kat__sort'), 'no sort select');
  assert.equal(rows(narrow).length, 5, 'the address filters nothing there');
  await narrow.close();
});

test('K.C21: a katalog-manager that is updated meanwhile is listed by its scans at the next read', async () => {
  let at = older;
  const c = await open(PATH, (a) => at.answer(a));
  at = server;
  await c.note({ type: 'item' });
  await c.until(() => columns(c).includes('library') && rows(c).length === 50, 'the list of scans');
  await c.close();
});

test('K.C21: while a scan runs, the list is read again every 10 seconds, and no longer once none does', async () => {
  let running = true;
  const c = await open(PATH, async (a) => {
    const answer = await server.answer(a);
    if (SCANS.test(a.query) && !running) {
      for (const r of (answer.data as { scans: { rows: { status: string }[] } }).scans.rows) r.status = 'done';
    }
    return answer;
  });
  const reads = () => c.requests(SCANS).length;
  const first = reads();
  mock.timers.tick(9_999);
  assert.equal(reads(), first);
  running = false;
  mock.timers.tick(1);
  await c.until(() => reads() === first + 1 && !c.text(rows(c)[0]).includes('running'), 'read again');
  mock.timers.tick(60_000);
  assert.equal(reads(), first + 1);
  await c.close();
});

const bar = (c: Console) => c.find('[role="toolbar"]')!;
const scanNow = (c: Console) => c.button(/^scan now/, bar(c)) as HTMLButtonElement;
const menuItems = (c: Console) => c.all('[role="menu"] [role="menuitem"]').map((i) => c.text(i));
const STARTS = /\b(scanLibrary|scanLibraries|triggerScan)\b/;
const started = (c: Console) => c.requests(STARTS).map((a) => [STARTS.exec(a.query)![1], a.variables.id ?? null]);
/** The stand-in with the libraries answered as given. */
const withLibraries = (libraries: { id: string; name: string }[], at = () => server) => async (a: Asked) => {
  const answer = await at().answer(a);
  if (/\blibraries\s*\{/.test(a.query) && answer.data) (answer.data as { libraries: unknown }).libraries = libraries;
  return answer;
};

test('K.C21: with several libraries scan now is a menu of every library and each by name, and scans the one picked', async () => {
  const c = await open();
  await c.until(() => facet(c, 'library'), 'the libraries');
  const button = scanNow(c);
  assert.equal(button.getAttribute('aria-haspopup'), 'menu');
  assert.ok(button.classList.contains('kat__scannow'), 'the emphasized one');
  assert.equal(c.all('button', bar(c)).filter((b) => c.text(b).startsWith('scan now')).length, 1);
  await c.click(button);
  assert.deepEqual(menuItems(c), ['every library', 'Movies', 'Shows']);
  // a library's name keeps its case where the menu lowercases its words
  assert.deepEqual(c.all('[role="menu"] .nc-keep-case').map((e) => c.text(e)), ['Movies', 'Shows']);
  const reads = c.requests(SCANS).length;
  await c.click(c.button('Shows'));
  await c.until(() => c.text().includes('scan started'), 'the toast');
  assert.deepEqual(started(c), [['scanLibrary', 'shows']]);
  await c.until(() => c.requests(SCANS).length > reads, 'the list is read again');
  await c.until(() => document.activeElement === scanNow(c), 'the focus is back on scan now');
  await c.close();
});

test('K.C21: every library scans each, and the toast counts the scans answered', async () => {
  const c = await open();
  await c.until(() => facet(c, 'library'), 'the libraries');
  await c.click(scanNow(c));
  await c.click(c.button('every library'));
  await c.until(() => c.text().includes('2 scans started'), 'the toast');
  assert.deepEqual(started(c), [['scanLibraries', null]]);
  await c.close();
});

test('K.C21: with one library scan now scans that library, without a menu', async () => {
  const c = await open(PATH, withLibraries([{ id: 'movies', name: 'Movies' }]));
  await c.until(() => facet(c, 'library'), 'the libraries');
  assert.equal(scanNow(c).getAttribute('aria-haspopup'), null);
  assert.ok(scanNow(c).classList.contains('nc-btn--primary'));
  await c.click(scanNow(c));
  await c.until(() => c.text().includes('scan started'), 'the toast');
  assert.deepEqual(started(c), [['scanLibrary', 'movies']]);
  await c.until(() => document.activeElement === scanNow(c), 'the focus is back on scan now');
  await c.close();
});

test('K.C21: without libraries, without a list of scans, or with libraries that can’t be read, scan now is the scan of everything', async () => {
  const none = await open(PATH, withLibraries([]));
  const old = await open(PATH, older.answer);
  await old.click(scanNow(old));
  await old.until(() => old.text().includes('scan started'), 'the toast');
  assert.deepEqual(started(old), [['triggerScan', null]]);
  await old.close();
  await none.close();
  for (const answer of [withLibraries([]), (a: Asked) => (/\blibraries\s*\{/.test(a.query) ? { status: 502 } : server.answer(a))]) {
    const c = await open(PATH, answer);
    await c.until(() => !scanNow(c).disabled, 'can be pressed');
    await c.click(scanNow(c));
    await c.until(() => c.text().includes('scan started'), 'the toast');
    assert.deepEqual(started(c), [['triggerScan', null]]);
    await c.close();
  }
});

test('K.C21: scan now waits for the libraries', async () => {
  let release: () => void = () => {};
  const c = await open(PATH, async (a) => {
    // the libraries' names, not what their scans do
    if (/libraries \{ id name \}/.test(a.query)) await new Promise<void>((r) => (release = r));
    return server.answer(a);
  });
  assert.equal(scanNow(c).disabled, true);
  release();
  await c.until(() => facet(c, 'library'), 'the libraries');
  assert.equal(scanNow(c).disabled, false);
  await c.close();
});

test('K.C21: a scan that couldn’t start is a banner with the server’s words under details, and the focus goes back', async () => {
  const c = await open(PATH, (a) => (STARTS.test(a.query) ? { errors: [{ message: 'the library has no folder to scan' }] } : server.answer(a)));
  await c.until(() => facet(c, 'library'), 'the libraries');
  await c.click(scanNow(c));
  await c.click(c.button('Movies'));
  await c.until(() => c.text().includes('couldn’t start the scan'), 'the banner');
  assert.ok(!c.text().includes('scan started'));
  await c.until(() => document.activeElement === scanNow(c), 'the focus is back on scan now');
  await c.close();
});

test('K.C21: the empty state of several libraries has the same menu', async () => {
  const c = await openConsole(PATH, async (a) => {
    const answer = await server.answer(a);
    if (SCANS.test(a.query)) return { data: { scans: { total: 0, nextCursor: null, rows: [] } } };
    return answer;
  });
  await c.until(() => c.text().includes('no scans yet'), 'the empty state');
  await c.click(c.button(/^scan now/, c.find('.nc-empty')!));
  assert.deepEqual(menuItems(c), ['every library', 'Movies', 'Shows']);
  await c.close();
});

const libraryFacts = (c: Console, name: string) => c.find(`[aria-label="${name}"].kat__facts-row`);
const factPairs = (c: Console, name: string) => {
  const facts = libraryFacts(c, name)!;
  const names = c.all('dt', facts).map((e) => c.text(e));
  const values = c.all('dd', facts).map((e) => c.text(e));
  return names.map((n, i) => [n, values[i]]);
};

test('K.C21: the library the filter names says when it is scanned, when next, and that its folders can’t be watched', async () => {
  const c = await open();
  await c.until(() => facet(c, 'library'), 'the libraries');
  assert.ok(!c.find('.kat__facts-row'), 'none while every library is listed');
  await c.type(facet(c, 'library'), 'movies');
  await c.until(() => libraryFacts(c, 'Movies'), 'its facts');
  const movies = factPairs(c, 'Movies');
  assert.deepEqual(movies.map(([n]) => n), ['scans', 'next scan']);
  assert.equal(movies[0][1], 'every 6 hours');
  assert.ok(libraryFacts(c, 'Movies')!.querySelector('time'), 'next scan is the date cell');
  await c.type(facet(c, 'library'), 'shows');
  await c.until(() => libraryFacts(c, 'Shows'), 'the shows');
  const shows = factPairs(c, 'Shows');
  assert.deepEqual(shows.map(([n]) => n), ['scans', 'next scan', 'watching']);
  assert.equal(shows[0][1], 'when files change');
  assert.equal(shows[2][1], 'warning: unavailablethe folder reports no changes to the catalog');
  await c.close();
});

test('K.C21: a katalog-manager without the next scan or without watching says neither, and the list works', async () => {
  const refuse = (field: string) => (a: Asked) =>
    new RegExp(`libraries \\{[^}]*\\b${field}\\b`).test(a.query)
      ? { errors: [{ message: `Cannot query field "${field}" on type "Library".` }] }
      : server.answer(a);
  const older1 = await open(`${PATH}?library=shows`, refuse('nextScan'));
  await older1.until(() => facet(older1, 'library'), 'the libraries');
  await older1.until(() => older1.requests(/query LibraryScans\b/).length, 'asked');
  assert.ok(!older1.find('.kat__facts-row'));
  assert.ok(rows(older1).length);
  assert.ok(!older1.text().includes('couldn’t'));
  await older1.close();
  const older2 = await open(`${PATH}?library=shows`, refuse('watching'));
  await older2.until(() => libraryFacts(older2, 'Shows'), 'its facts');
  assert.deepEqual(factPairs(older2, 'Shows').map(([n]) => n), ['scans', 'next scan']);
  await older2.close();
});

test('K.C21: a scan of the changed files says so under what started it', async () => {
  const c = await open(`${PATH}?by=watch`);
  assert.equal(c.text(rows(c)[0].children[2] as Element), 'a file changethe changed files');
  await c.close();
  const full = await open(`${PATH}?by=admin`);
  assert.ok(!full.text(rows(full)[0]).includes('changed files'));
  await full.close();
});

test('K.C21: the list is read again when the window comes back to the front', async () => {
  const c = await open();
  const reads = c.requests(SCANS).length;
  document.dispatchEvent(new window.Event('visibilitychange'));
  await c.until(() => c.requests(SCANS).length === reads + 1, 'read again');
  await c.close();
});

test('K.C21: a change on the catalog’s stream reads the libraries’ next scans and watching again', async () => {
  const c = await open(`${PATH}?library=shows`);
  await c.until(() => libraryFacts(c, 'Shows'), 'its facts');
  const asked = (what: RegExp) => c.requests(what).length;
  const [schedules, watches] = [asked(/query LibraryScans\b/), asked(/query LibraryWatching\b/)];
  await c.note({ type: 'item' });
  await c.until(() => asked(/query LibraryScans\b/) > schedules && asked(/query LibraryWatching\b/) > watches, 'asked again');
  await c.close();
});

/** Out of sight, or back, as the browser says it. */
const sight = (state: 'hidden' | 'visible') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new window.Event('visibilitychange'));
};
/** Lets ms pass, as long as a debounced catalog event takes to be read. */
const pass = async (c: Console, ms = 1500) => {
  const end = Date.now() + ms;
  await c.until(() => Date.now() > end);
};
/** The stand-in with its libraries cut to those keep keeps. */
const onlyLibraries = (keep: (id: string) => boolean) => async (a: Asked) => {
  const answer = await server.answer(a);
  const data = answer.data as { libraries?: { id: string }[] } | undefined;
  if (data?.libraries) data.libraries = data.libraries.filter((l) => keep(l.id));
  return answer;
};

test('K.C21: after show 50 more the focus is back on the button, and once every row is there on the first new one', async () => {
  let release: (() => void) | null = null;
  const c = await open(PATH, async (a) => {
    if (SCANS.test(a.query) && a.variables.after) await new Promise<void>((r) => (release = r));
    return server.answer(a);
  });
  const more = () => c.button(/^show /) as HTMLElement;
  // a browser takes the focus from a button that waits; this one does not
  const press = async () => {
    more().focus();
    await c.click(more());
    await c.until(() => release, 'the page is held');
    // (this one won't blur a disabled button either: enabled for the blur)
    const held = document.activeElement as HTMLButtonElement;
    held.disabled = false;
    held.blur();
    held.disabled = true;
    assert.ok(document.activeElement === document.body, 'the focus is dropped');
    release!();
    release = null;
  };
  await press();
  await c.until(() => rows(c).length === 100 && document.activeElement === more(), 'back on the button');
  // the stand-in's scans grow as tests start some
  const all = await total();
  await press();
  await c.until(() => rows(c).length === all && document.activeElement === rows(c)[100], 'on the first new row');
  await c.close();
});

test('K.C21: a re-read that fails leaves the rows under a banner, and when the next one succeeds the focus on its try again goes to the list', async () => {
  let down = false;
  const c = await open(PATH, (a) => (down && SCANS.test(a.query) ? { status: 502 } : server.answer(a)));
  down = true;
  await c.note({ type: 'item' });
  await c.until(() => c.text().includes('couldn’t refresh the scans'), 'the banner');
  assert.equal(rows(c).length, 50);
  (c.button('try again') as HTMLElement).focus();
  down = false;
  await c.note({ type: 'item' });
  await c.until(() => !c.text().includes('couldn’t refresh') && document.activeElement === rows(c)[0], 'the focus on the list');
  await c.close();
});

test('K.C21: a next page that fails leaves the rows under a banner; a later re-read takes it away and the focus goes to show more', async () => {
  const c = await open(PATH, (a) => (SCANS.test(a.query) && a.variables.after ? { status: 502 } : server.answer(a)));
  (c.button('show 50 more') as HTMLElement).focus();
  await c.click(c.button('show 50 more'));
  await c.until(() => c.button('try again') && document.activeElement === c.button('try again'), 'on try again');
  assert.ok(c.text().includes('couldn’t load the scans'));
  assert.equal(rows(c).length, 50);
  await c.note({ type: 'item' });
  await c.until(() => !c.button('try again') && document.activeElement === c.button('show 50 more'), 'on show more');
  await c.close();
});

test('K.C21: a window out of sight is not read again, by its timer or the catalog’s stream; back, it is read once', async () => {
  const c = await open();
  const reads = () => c.requests(SCANS).length;
  const first = reads();
  sight('hidden');
  mock.timers.tick(10_000);
  await c.note({ type: 'item' });
  await pass(c);
  assert.equal(reads(), first);
  sight('visible');
  await c.until(() => reads() === first + 1, 'read once');
  await pass(c, 200);
  assert.equal(reads(), first + 1);
  await c.close();
});

test('K.C21: with one library its facts are there without a filter', async () => {
  const c = await open(PATH, onlyLibraries((id) => id === 'movies'));
  await c.until(() => libraryFacts(c, 'Movies'), 'its facts');
  await c.close();
});

test('K.C21: a filter on a library that is gone leaves the address, the others staying', async () => {
  let gone = false;
  const kept = onlyLibraries((id) => id !== 'shows');
  const c = await open(`${PATH}?library=shows&state=failed`, (a) => (gone ? kept(a) : server.answer(a)));
  await c.until(() => facet(c, 'library')?.value === 'shows', 'the filter');
  gone = true;
  await c.note({ type: 'item' });
  await c.until(() => address() === '?state=failed' && last(c).library === null, 'gone from the address and the question');
  await c.close();
});

test('K.C21: another column picked in the sort select starts with the most first', async () => {
  const c = await open(`${PATH}?sort=added&dir=asc`, server.answer, { box: 390 });
  await c.type(c.find('.kat__sort select') as unknown as HTMLInputElement, 'gone');
  await c.until(() => last(c).sort === 'GONE', 'sorted by gone');
  assert.deepEqual([last(c).descending, address()], [true, '?sort=gone']);
  await c.close();
});

test('K.C21: a katalog-manager with libraries but without the list of scans has no menu of libraries', async () => {
  const c = await open(PATH, (a) => (/\blibraries\s*\{/.test(a.query) ? server.answer(a) : older.answer(a)));
  // the libraries are answered
  await pass(c, 200);
  assert.equal(scanNow(c).getAttribute('aria-haspopup'), null);
  await c.click(scanNow(c));
  await c.until(() => started(c).length, 'sent');
  assert.deepEqual(started(c), [['triggerScan', null]]);
  await c.close();
});

test('K.C21: a next page refused because the list of scans is gone reads the older list from the top, not onto the rows', async () => {
  let turned = false;
  const c = await open(PATH, (a) => (turned ? older.answer(a) : server.answer(a)));
  turned = true;
  await c.click(c.button('show 50 more'));
  await c.until(() => columns(c).includes('files') && rows(c).length === 5, 'the older list, from the top');
  await c.close();
});

test('K.C21: only a failed scan has its error under the state', async () => {
  const c = await open(PATH, async (a) => {
    const answer = await server.answer(a);
    if (SCANS.test(a.query)) {
      for (const r of (answer.data as { scans: { rows: { errorMessage: string | null }[] } }).scans.rows) r.errorMessage ??= 'left over from an earlier run';
    }
    return answer;
  });
  assert.ok(c.text().includes('permission denied'));
  assert.ok(!c.text().includes('left over'));
  await c.close();
});

test('K.C21: the timer re-reads an older katalog-manager’s scan jobs alone, not the list it refused or the libraries', async () => {
  const c = await open(PATH, older.answer);
  await pass(c, 200);
  const before = c.asked.length;
  const since = (what: RegExp) => c.asked.slice(before).filter((a) => what.test(a.query)).length;
  mock.timers.tick(10_000);
  await c.until(() => since(JOBS), 'read again');
  await pass(c, 200);
  assert.deepEqual([since(JOBS), since(SCANS), since(/\blibraries\s*\{/)], [1, 0, 0]);
  // what comes by the catalog's stream asks the list of scans first again
  await c.note({ type: 'item' });
  await c.until(() => since(SCANS), 'the list of scans is asked');
  await c.close();
});
