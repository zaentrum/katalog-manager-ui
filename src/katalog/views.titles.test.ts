import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// K.C4: the view titles, driven against the harness's stand-in.

let server: Awaited<ReturnType<typeof standIn>>;
let older: Awaited<ReturnType<typeof standIn>>;
let bare: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  [server, older, bare] = await Promise.all([standIn(), standIn('old'), standIn('nolibraries')]);
});
after(() => {
  server.stop();
  older.stop();
  bare.stop();
});

const TITLES = /query Titles\b/;
const links = (c: Console) => c.all('table[aria-label="titles"] tbody a');
const count = (c: Console) => c.text(c.find('.nc-filterbar__count'));
const footer = (c: Console) => c.text(c.find('.kat__more span'));
const columns = (c: Console) => c.all('table[aria-label="titles"] thead th').map((th) => c.text(th));
const facets = (c: Console) => c.all('.nc-filterbar__facet-label').map((l) => c.text(l));
const facet = (c: Console, name: string) =>
  c.all('.nc-filterbar__facet').find((f) => c.text(f.querySelector('.nc-filterbar__facet-label')) === name)?.querySelector('select') as unknown as HTMLInputElement;
const address = () => window.location.search;
/** The variables of the latest read of the list. */
const last = (c: Console) => c.requests(TITLES).at(-1)!.variables;
const total = async () => (await server.answer({ query: 'query Titles { titles(first: 1) { total } }', variables: {} })).data as { titles: { total: number } };

async function open(path = '/katalog/', answer: (a: Asked) => Answered | Promise<Answered> = server.answer) {
  const c = await openConsole(path, answer);
  await c.until(() => links(c).length, 'the rows');
  return c;
}

test('K.C4: 50 rows and the count of all that match, then show 50 more after the cursor', async () => {
  const all = (await total()).titles.total;
  const c = await open();
  assert.equal(links(c).length, 50);
  assert.ok(all > 200, 'the stand-in holds more than the old list showed');
  await c.until(() => count(c) === String(all), 'the count of all');
  assert.equal(footer(c), `50 of ${all}`);
  await c.click(c.button('show 50 more'));
  await c.until(() => links(c).length === 100, 'the next page');
  assert.equal(footer(c), `100 of ${all}`);
  assert.equal(typeof last(c).after, 'string');
  assert.equal(new Set(links(c).map((a) => a.getAttribute('href'))).size, 100);
  // how many rows are shown is not in the address
  assert.equal(address(), '');
  await c.close();
});

test('K.C4: the columns library, match and added, and their cells', async () => {
  const c = await open();
  await c.until(() => columns(c).includes('library'), 'the library column');
  assert.deepEqual(columns(c), ['title', 'type', 'year', 'library', 'match', 'has original', 'original', 'package', 'packaged', 'status', 'added']);
  const cells = Array.from(c.find('table[aria-label="titles"] tbody tr')!.children).map((td) => c.text(td as Element));
  assert.equal(cells[3], 'Shows');
  assert.equal(cells[4], 'matched');
  assert.ok(c.find('table[aria-label="titles"] tbody tr time'), 'added is the date cell');
  await c.close();
});

test('K.C4: a catalog without libraries has no column library and no filter library or file, and ignores both in the address', async () => {
  const c = await open('/katalog/?library=movies&file=gone', bare.answer);
  assert.deepEqual(facets(c), ['type', 'genre', 'year', 'match', 'has original']);
  assert.ok(!columns(c).includes('library'));
  assert.equal(last(c).library, null);
  assert.equal(last(c).missing, null);
  await c.close();
});

test('K.C4: a shared link with search, filters and sort asks for exactly that list, and shows it', async () => {
  const c = await open('/katalog/?type=movie&library=movies&match=not-matched&sort=title&dir=desc');
  assert.equal(c.requests(TITLES).length, 1, 'no read without them first');
  const v = last(c);
  assert.deepEqual([v.type, v.library, v.match, v.sort, v.descending], ['movie', 'movies', 'NOT_MATCHED', 'TITLE', true]);
  await c.until(() => count(c).includes(' of '), 'the count of the filtered list');
  assert.equal(facet(c, 'library').value, 'movies');
  assert.equal(facet(c, 'match').value, 'not-matched');
  assert.equal(c.find('table[aria-label="titles"] th[aria-sort]')?.getAttribute('aria-sort'), 'descending');
  await c.close();
});

test('K.C4: an unknown value in the address is ignored: the whole list, no error', async () => {
  const c = await open('/katalog/?type=polka&genre=Polka&library=nowhere&match=perhaps&file=x&original=x&year=x&sort=x&dir=x');
  const v = last(c);
  assert.deepEqual([v.type, v.genre, v.library, v.match, v.missing, v.hasOriginal, v.year, v.sort, v.descending], [null, null, null, null, null, null, null, 'ADDED', true]);
  await c.until(() => /^\d+$/.test(count(c)), 'an unfiltered count');
  assert.equal((c.button('clear all') as HTMLButtonElement).disabled, true);
  await c.close();
});

test('K.C4: a filter and a sort replace the address and start from the first 50 rows; clear all keeps the sort', async () => {
  const c = await open();
  await c.until(() => facet(c, 'library'), 'the library filter');
  const entries = window.history.length;
  await c.click(c.button('show 50 more'));
  await c.until(() => links(c).length === 100);
  await c.click(c.all('table[aria-label="titles"] thead button').find((b) => c.text(b) === 'year'));
  await c.until(() => last(c).sort === 'YEAR' && links(c).length === 50, 'sorted by year, from the top');
  assert.equal(last(c).descending, true);
  assert.equal(last(c).after, null);
  assert.equal(address(), '?sort=year');
  await c.click(c.all('table[aria-label="titles"] thead button').find((b) => c.text(b) === 'year'));
  await c.until(() => last(c).descending === false);
  assert.equal(address(), '?sort=year&dir=asc');
  await c.type(facet(c, 'library'), 'shows');
  await c.until(() => last(c).library === 'shows' && count(c).includes(' of '), 'the shows');
  assert.equal(address(), '?library=shows&sort=year&dir=asc');
  await c.click(c.button('clear all'));
  await c.until(() => last(c).library === null);
  assert.equal(address(), '?sort=year&dir=asc');
  assert.equal(window.history.length, entries);
  await c.close();
});

test('K.C4: the search is asked once the typing stops, and is in the address at every letter', async () => {
  const c = await open();
  const box = c.find('input[type="search"]') as HTMLInputElement;
  const reads = c.requests(TITLES).length;
  await c.type(box, 'ha');
  await c.type(box, 'halv');
  assert.equal(address(), '?q=halv');
  await c.until(() => last(c).search === 'halv', 'the search');
  assert.equal(c.requests(TITLES).length, reads + 1);
  await c.until(() => links(c).length === 1, 'its one title');
  await c.close();
});

test('K.C4: a filter changed while show 50 more is on its way mixes no two lists', async () => {
  let release: () => void = () => {};
  const c = await open('/katalog/', async (a) => {
    const answer = await server.answer(a);
    if (a.variables.after) await new Promise<void>((r) => (release = r));
    return answer;
  });
  await c.click(c.button('show 50 more'));
  await c.until(() => c.requests(TITLES).some((a) => a.variables.after), 'the next page is asked');
  await c.type(facet(c, 'type'), 'series');
  await c.until(() => links(c).length === 4, 'the series');
  release();
  await new Promise((r) => setTimeout(r, 30));
  await c.until(() => true);
  assert.equal(links(c).length, 4);
  assert.equal(count(c).startsWith('4 of '), true);
  await c.close();
});

test('K.C4: a next page that fails leaves the rows and offers try again', async () => {
  let down = true;
  const c = await open('/katalog/', (a) => (a.variables.after && down ? { status: 502 } : server.answer(a)));
  await c.click(c.button('show 50 more'));
  await c.until(() => c.text().includes('couldn’t load the titles'), 'the banner');
  assert.equal(links(c).length, 50);
  // assert.ok, not equal: a failing equal would print the whole node
  assert.ok(!c.button('show 50 more'), 'no button beside the banner');
  down = false;
  await c.click(c.button('try again'));
  await c.until(() => links(c).length === 100, 'the page');
  assert.ok(!c.text().includes('couldn’t load the titles'));
  assert.ok(c.button('show 50 more'));
  await c.close();
});

test('K.C4: a catalog event reads the rows shown again and keeps them: nobody is thrown back to the first 50', async () => {
  const c = await open();
  await c.click(c.button('show 50 more'));
  await c.until(() => links(c).length === 100);
  const first = links(c)[0];
  const reads = c.requests(TITLES).length;
  await c.note({ type: 'catalog.updated' });
  await c.until(() => c.requests(TITLES).length > reads, 'read again');
  assert.equal(last(c).first, 100);
  assert.equal(last(c).after, null);
  await new Promise((r) => setTimeout(r, 30));
  await c.until(() => true);
  assert.equal(links(c).length, 100);
  assert.ok(links(c)[0] === first, 'the row is the same element: the place stays');
  assert.equal(footer(c).startsWith('100 of '), true);
  await c.close();
});

test('K.C4: a list that can’t be read says so with try again', async () => {
  let down = true;
  const c = await openConsole('/katalog/', (a) => (TITLES.test(a.query) && down ? { status: 502 } : server.answer(a)));
  await c.until(() => c.text().includes('couldn’t load the titles'), 'the empty state');
  down = false;
  await c.click(c.button('try again'));
  await c.until(() => links(c).length === 50);
  await c.close();
});

test('K.C4: download CSV asks titles.csv with exactly the filters shown, and a failure is a banner', async () => {
  const c = await open('/katalog/?type=movie&library=movies&sort=original');
  await c.click(c.button('download CSV'));
  await c.until(() => c.text().includes('couldn’t download the CSV'), 'the stand-in here has no file');
  assert.deepEqual(c.fetched.filter((u) => u.includes('titles.csv')), ['/api/manage/titles.csv?type=movie&library=movies&sort=ORIGINAL_SIZE&descending=true']);
  await c.close();
});

test('K.C4: against a katalog-manager without titles the page shows the list it has, and no more', async () => {
  const c = await open('/katalog/?type=movie&match=matched&sort=year', older.answer);
  assert.equal(c.requests(TITLES).length, 1);
  assert.equal(links(c).length, 200);
  assert.deepEqual(columns(c), ['title', 'type', 'year', 'packaged', 'status']);
  assert.deepEqual(facets(c), ['type', 'genre', 'year']);
  assert.ok(!c.button('download CSV'), 'no CSV');
  assert.ok(!c.button(/^show /), 'no show more');
  assert.equal(c.all('table[aria-label="titles"] thead button').length, 0);
  // 200 rows may not be all of them: no count is made up
  assert.equal(count(c), '');
  await c.type(facet(c, 'type'), 'series');
  await c.until(() => links(c).length === 4);
  assert.equal(count(c), '4');
  await c.close();
});
