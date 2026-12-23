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
  // 200 rows may not be all of them: no count is made up, and the footer says
  // which they are
  assert.equal(count(c), '');
  assert.equal(footer(c), 'newest 200');
  await c.type(facet(c, 'type'), 'series');
  await c.until(() => links(c).length === 4);
  assert.equal(count(c), '4');
  assert.equal(footer(c), '4 of 4');
  await c.close();
});

test('K.C4: a katalog-manager that had no titles is asked again at the next read, and used once it has them', async () => {
  let updated = false;
  const c = await open('/katalog/?type=movie', (a) => (updated ? server.answer(a) : older.answer(a)));
  assert.deepEqual(columns(c), ['title', 'type', 'year', 'packaged', 'status']);
  updated = true;
  await c.note({ type: 'catalog.updated' });
  await c.until(() => columns(c).includes('library') && columns(c).includes('added'), 'the list of titles');
  assert.ok(columns(c).includes('original'), 'and its sizes');
  const next = () => c.button(/^show \d+ more$/);
  await c.until(next, 'and its next page');
  assert.match(footer(c), /^200 of [\d,]+$/);
  // and the other way: a next page asked of one without titles
  updated = false;
  await c.click(next());
  await c.until(() => footer(c) === 'newest 200', 'its list again');
  assert.ok(!columns(c).includes('added'));
  assert.ok(!c.text().includes('couldn’t'), 'and no banner');
  // a changed filter asks titles again too
  updated = true;
  await c.type(facet(c, 'type'), 'series');
  await c.until(() => columns(c).includes('added') && links(c).length === 4, 'the series of titles');
  await c.close();
});

// the button that has the focus is off while its page is read: a browser takes
// the focus from it, happy-dom doesn't
const dropFocus = () => (document.activeElement as HTMLElement).blur();

test('K.C4: after show 50 more the focus is back on it, or on the first new row once every row is there', async () => {
  let release: (() => void) | null = null;
  let last = false;
  const c = await open('/katalog/', async (a) => {
    const answer = await server.answer(a);
    if (a.variables.after) {
      await new Promise<void>((r) => (release = r));
      if (last) (answer.data as { titles: { nextCursor: null } }).titles.nextCursor = null;
    }
    return answer;
  });
  const press = async () => {
    (c.button('show 50 more') as HTMLElement).focus();
    await c.click(c.button('show 50 more'));
    await c.until(() => release, 'the page is held');
    dropFocus();
    release!();
    release = null;
  };
  await press();
  await c.until(() => links(c).length === 100 && document.activeElement === c.button('show 50 more'), 'back on the button');
  last = true;
  await press();
  await c.until(() => links(c).length === 150 && document.activeElement === links(c)[100], 'on the first new row');
  await c.close();
});

test('K.C4: after a next page that failed the focus is on try again, and after it on the first new row', async () => {
  let down = true;
  const c = await open('/katalog/', (a) => (a.variables.after && down ? { status: 502 } : server.answer(a)));
  (c.button('show 50 more') as HTMLElement).focus();
  await c.click(c.button('show 50 more'));
  await c.until(() => c.button('try again') && document.activeElement === c.button('try again'), 'on try again');
  await c.click(c.button('try again'));
  await c.until(() => c.requests(TITLES).length === 3 && c.button('try again') && document.activeElement === c.button('try again'), 'on try again, again');
  down = false;
  await c.click(c.button('try again'));
  await c.until(() => links(c).length === 100 && document.activeElement === links(c)[50], 'on the first new row');
  await c.close();
});

test('K.C4: try again on a list that couldn’t be read or read again gives the focus to a row', async () => {
  let down = true;
  const c = await openConsole('/katalog/', (a) => (TITLES.test(a.query) && down ? { status: 502 } : server.answer(a)));
  const retry = async () => {
    const button = await c.until(() => c.button('try again'), 'try again');
    button.focus();
    await c.click(button);
  };
  await retry();
  await c.until(() => c.requests(TITLES).length === 2 && c.button('try again') && document.activeElement === c.button('try again'), 'on try again');
  down = false;
  await retry();
  await c.until(() => links(c).length === 50 && document.activeElement === links(c)[0], 'the first row');
  // the rows are there and a read of them again fails
  down = true;
  dropFocus();
  await c.note({ type: 'catalog.updated' });
  await c.until(() => c.text().includes('couldn’t refresh the titles'), 'the banner');
  down = false;
  await retry();
  await c.until(() => !c.text().includes('couldn’t refresh') && document.activeElement === links(c)[0], 'the first row again');
  await c.close();
});

test('K.C21: a read that comes by itself and takes try again away gives the focus to a row', async () => {
  let down = true;
  const c = await openConsole('/katalog/', (a) => (TITLES.test(a.query) && down ? { status: 502 } : server.answer(a)));
  const retry = await c.until(() => c.button('try again'), 'try again');
  retry.focus();
  down = false;
  await c.note({ type: 'catalog.updated' });
  await c.until(() => links(c).length === 50 && document.activeElement === links(c)[0], 'the first row');
  await c.close();
});

test('K.C4: after a silent renew of the token the next page is asked with the new one', async () => {
  const c = await open();
  await c.renew('renewed');
  await c.click(c.button('show 50 more'));
  await c.until(() => links(c).length === 100);
  const at = c.asked.findIndex((a) => TITLES.test(a.query) && a.variables.after);
  assert.match(c.bearers[at], /\.renewed$/);
  await c.close();
});

test('K.C4: a cursor the server refuses brings the next page all the same, without a banner', async () => {
  let refused = false;
  const c = await open('/katalog/', (a) => {
    if (!a.variables.after || refused) return server.answer(a);
    refused = true;
    return { errors: [{ message: 'after is a cursor of other filters or another order', extensions: { code: 'BAD_CURSOR' } }] };
  });
  await c.click(c.button('show 50 more'));
  await c.until(() => links(c).length === 100, 'the next rows');
  assert.ok(!c.text().includes('couldn’t'), 'no banner');
  await c.close();
});

test('K.C4: a catalog event reads the libraries again', async () => {
  const LIBRARIES = /\blibraries\s*\{/;
  const c = await open();
  await c.until(() => columns(c).includes('library'), 'the libraries');
  const reads = c.requests(LIBRARIES).length;
  await c.note({ type: 'catalog.updated' });
  await c.until(() => c.requests(LIBRARIES).length > reads, 'read again');
  await c.close();
});

test('K.C4: the title page goes back to the list with its filters and sort', async () => {
  const c = await open('/katalog/?type=series&sort=title');
  await c.click(links(c)[0]);
  await c.until(() => window.location.pathname.startsWith('/katalog/item/') && c.button('titles'), 'the title page');
  await c.click(c.button('titles'));
  await c.until(() => links(c).length === 4, 'the series again');
  assert.equal(address(), '?type=series&sort=title');
  await c.close();
});

test('K.C4: a title deleted from its page goes back to the list with its filters, done whole or in part', async (t) => {
  for (const partly of [false, true]) {
    // its own stand-in: the delete changes what it holds
    const own = await standIn();
    t.after(() => own.stop());
    const c = await open('/katalog/?type=series&sort=title', async (a) => {
      const answer = await own.answer(a);
      if (partly && /\bdeleteItem\(/.test(a.query)) Object.assign((answer.data as { deleteItem: object }).deleteItem, { errors: ['one file stays'] });
      return answer;
    });
    const foot = (name: string | RegExp) => c.button(name, c.find('.nc-modal__footer', c.dialog()!)!);
    await c.click(links(c).find((a) => c.text(a) === 'Pellam Bay'));
    await c.click(await c.until(() => c.button('delete'), 'the delete button'));
    await c.until(() => c.dialog() && !c.find('.nc-spinner', c.dialog()!), 'what goes');
    await c.click(foot(/^delete/));
    // done in part, the dialog stays until it is closed
    if (partly) await c.click(await c.until(() => c.text(c.dialog()).includes('partly deleted') && foot('close'), 'what went'));
    await c.until(() => !c.dialog() && c.text().includes('deleted “Pellam Bay”') && links(c).length, 'the list and its notice');
    assert.equal(address(), '?type=series&sort=title', partly ? 'closed after a part' : 'all gone');
    await c.close();
  }
});

test('K.C4: the filter bar and the footer give one number, when titles were removed under the rows', async () => {
  const c = await open('/katalog/', async (a) => {
    const answer = await server.answer(a);
    // fewer match now than the two pages hold
    if (a.variables.after) (answer.data as { titles: { total: number } }).titles.total = 90;
    return answer;
  });
  await c.click(c.button('show 50 more'));
  await c.until(() => links(c).length === 100);
  assert.equal(footer(c), '100 of 100');
  assert.equal(count(c), '100');
  await c.close();
});

test('K.C4: where the columns that sort are folded, a select beside download CSV sorts by the five, each in its first direction', async () => {
  // the widest box in which the table folds them
  const c = await openConsole('/katalog/?type=movie&sort=year', server.answer, { box: 871 });
  await c.until(() => links(c).length);
  const sort = c.field('sort');
  assert.deepEqual(c.all('option', sort).map((o) => c.text(o)), ['title', 'year', 'original', 'package', 'added']);
  assert.equal(sort.value, 'year');
  assert.ok(!c.find('.nc-filterbar')!.contains(sort), 'not in the filter bar');
  await c.type(sort, 'title');
  await c.until(() => last(c).sort === 'TITLE' && last(c).descending === false, 'title, from a to z');
  assert.equal(address(), '?type=movie&sort=title');
  await c.type(c.field('sort'), 'package');
  await c.until(() => last(c).sort === 'PACKAGE_SIZE' && last(c).descending === true, 'package, the biggest first');
  assert.equal(address(), '?type=movie&sort=package');
  await c.click(c.button('clear all'));
  await c.until(() => last(c).type === null);
  assert.equal(address(), '?sort=package');
  await c.close();
});

test('K.C4: no sort select where every column that sorts has its header, nor for an older katalog-manager', async () => {
  const labels = (c: Console) => c.all('label').map((l) => c.text(l));
  for (const [box, answer] of [
    [872, server.answer],
    [500, older.answer],
  ] as const) {
    const c = await openConsole('/katalog/', answer, { box });
    await c.until(() => links(c).length);
    assert.ok(!labels(c).includes('sort'), `at ${box}`);
    await c.close();
  }
});

test('K.C4: in a very narrow box type and status stand under the title too', async () => {
  for (const [box, heads] of [
    [250, ['title']],
    [300, ['title', 'type', 'status']],
  ] as const) {
    const c = await openConsole('/katalog/', server.answer, { box });
    await c.until(() => links(c).length);
    assert.deepEqual(columns(c), heads, `at ${box}`);
    const under = c.all('table[aria-label="titles"] tbody tr:first-child .nc-dt__popin-label').map((l) => c.text(l));
    assert.equal(under.includes('type') && under.includes('status'), box === 250, under.join());
    await c.close();
  }
});
