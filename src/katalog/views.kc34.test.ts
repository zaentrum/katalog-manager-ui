import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// K.C34: the views movies, series and other, as a table or as posters, driven
// against the harness's stand-in.

let server: Awaited<ReturnType<typeof standIn>>;
let older: Awaited<ReturnType<typeof standIn>>;
let noother: Awaited<ReturnType<typeof standIn>>;
let empty: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  [server, older, noother, empty] = await Promise.all([standIn(), standIn('old'), standIn('noother'), standIn('empty')]);
});
after(() => {
  server.stop();
  older.stop();
  noother.stop();
  empty.stop();
});

const TITLES = /query Titles\b/;
const nav = (c: Console) => c.all('.nc-sidenav__name').map((n) => c.text(n));
const navTo = (c: Console, name: string) => c.click(c.all('.nc-sidenav__view').find((v) => c.text(v.querySelector('.nc-sidenav__name')) === name));
const rows = (c: Console) => c.all('.kat__listbox tbody a');
const cards = (c: Console) => c.all('a.kat__card');
const shown = (c: Console) => (cards(c).length ? cards(c) : rows(c));
const count = (c: Console) => c.text(c.find('.nc-filterbar__count'));
const footer = (c: Console) => c.text(c.find('.kat__more span'));
const columns = (c: Console) => c.all('.kat__listbox thead th').map((th) => c.text(th));
const heading = (c: Console) => c.text(c.find('.kat__view h2'));
const pressed = (c: Console) => c.all('.kat__switch').map((b) => `${c.text(b)} ${b.getAttribute('aria-pressed')}`);
const last = (c: Console) => c.requests(TITLES).at(-1)!.variables;
const path = () => window.location.pathname + window.location.search;
const content = (c: Console) => c.find('.nc-applayout__content')!;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function open(at = '/katalog/movies', answer: (a: Asked) => Answered | Promise<Answered> = server.answer, box?: number) {
  const c = await openConsole(at, answer, box === undefined ? {} : { box });
  await c.until(() => shown(c).length, 'the titles');
  return c;
}

test('K.C34: the navigation holds movies, series, collections and other, and each view lists its own', async () => {
  const c = await open();
  await c.until(() => nav(c).includes('other'), 'other, which holds something');
  assert.deepEqual(nav(c), ['movies', 'series', 'missing', 'collections', 'other']);
  assert.equal(heading(c), 'movies');
  assert.equal(last(c).view, 'MOVIES');
  await navTo(c, 'series');
  await c.until(() => heading(c) === 'series' && rows(c).length === 4, 'the four series');
  assert.equal(path(), '/katalog/series');
  assert.equal(last(c).view, 'SERIES');
  assert.deepEqual(columns(c), ['title', 'year', 'seasons', 'episodes', 'missing', 'ready', 'files gone', 'size', 'match', 'status', 'added']);
  await navTo(c, 'other');
  await c.until(() => heading(c) === 'other' && rows(c).length === 3, 'the three others');
  assert.equal(last(c).view, 'OTHER');
  assert.deepEqual(columns(c).slice(0, 3), ['title', 'type', 'year']);
  assert.ok(!columns(c).includes('match'));
  assert.deepEqual(pressed(c), [], 'other is a table alone');
  await c.close();
});

test('K.C34: other is in the navigation only while it holds something', async () => {
  const c = await open('/katalog/movies', noother.answer);
  await c.until(() => c.requests(/view: OTHER, first: 1/).length, 'asked how many');
  await sleep(30);
  await c.until(() => true);
  assert.deepEqual(nav(c), ['movies', 'series', 'missing', 'collections']);
  await c.close();
});

test('K.C34: the old address leads to movies with its query, and to series with type=series', async () => {
  const c = await open('/katalog/?q=&sort=title&match=matched');
  assert.equal(path(), '/katalog/movies?q=&sort=title&match=matched');
  assert.deepEqual([last(c).view, last(c).sort, last(c).match], ['MOVIES', 'TITLE', 'MATCHED']);
  await c.close();
  const s = await open('/katalog/?type=series&sort=title');
  assert.equal(path(), '/katalog/series?sort=title');
  assert.equal(last(s).view, 'SERIES');
  assert.equal(last(s).type, null);
  await s.close();
});

// whether the DOM's localStorage or node's own stands differs between node's
// releases: the browser's is this one, put in place once the DOM stands
function storage(kept: Record<string, string> = {}) {
  const items = new Map(Object.entries(kept));
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) },
  });
}

test('K.C34: table or posters, remembered for each view in the browser', async () => {
  const seen = await openConsole('/katalog/series', server.answer, { before: () => storage({ 'katalog.layout.series': 'posters' }) });
  await seen.until(() => cards(seen).length === 4, 'as chosen before');
  await seen.close();
  const c = await openConsole('/katalog/movies', server.answer, { before: () => storage() });
  await c.until(() => shown(c).length, 'the titles');
  assert.deepEqual(pressed(c), ['table true', 'posters false']);
  await c.click(c.button('posters'));
  await c.until(() => cards(c).length === 50, 'posters');
  assert.deepEqual(pressed(c), ['table false', 'posters true']);
  assert.equal(globalThis.localStorage.getItem('katalog.layout.movies'), 'posters');
  assert.equal(path(), '/katalog/movies', 'the choice is not in the address');
  await navTo(c, 'series');
  await c.until(() => heading(c) === 'series' && shown(c).length === 4, 'series');
  assert.deepEqual(pressed(c), ['table true', 'posters false'], 'series has its own choice');
  await navTo(c, 'movies');
  await c.until(() => heading(c) === 'movies' && cards(c).length === 50, 'movies still as posters');
  await c.click(c.button('table'));
  await c.until(() => rows(c).length === 50 && !cards(c).length, 'the table again');
  assert.equal(globalThis.localStorage.getItem('katalog.layout.movies'), 'table');
  await c.close();
});

test('K.C34: without the browser’s storage the views open as tables, and a choice holds while the console is open', async () => {
  const c = await open();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('denied');
    },
  });
  await navTo(c, 'series');
  await c.until(() => heading(c) === 'series' && rows(c).length === 4, 'a table where nothing can be read');
  await c.click(c.button('posters'));
  await c.until(() => cards(c).length === 4, 'posters');
  await navTo(c, 'movies');
  await c.until(() => heading(c) === 'movies' && rows(c).length);
  await navTo(c, 'series');
  await c.until(() => heading(c) === 'series' && cards(c).length === 4, 'posters, kept');
  await c.close();
});

test('K.C34: search, filters, sort, count and show 50 more are the same as posters', async () => {
  const c = await open();
  await c.until(() => /^\d+$/.test(count(c)), 'the count');
  const all = count(c);
  const order = rows(c).map((a) => a.getAttribute('href'));
  const vars = { ...last(c) };
  await c.click(c.button('posters'));
  await c.until(() => cards(c).length === 50);
  assert.deepEqual(cards(c).map((a) => a.getAttribute('href')), order, 'the same rows in the same order');
  assert.equal(count(c), all);
  assert.equal(footer(c), `50 of ${all}`);
  await c.click(c.button('show 50 more'));
  await c.until(() => cards(c).length === 100, 'the next page');
  assert.equal(footer(c), `100 of ${all}`);
  // posters have no headers: every sort of the view stands in the select
  const sort = c.field('sort');
  assert.deepEqual(c.all('option', sort).map((o) => c.text(o)), ['added', 'title', 'year', 'original', 'package']);
  await c.type(sort, 'title');
  await c.until(() => last(c).sort === 'TITLE' && cards(c).length === 50, 'sorted');
  assert.equal(path(), '/katalog/movies?sort=title');
  await c.type(c.find('input[type="search"]') as HTMLInputElement, 'zzzzzz');
  await c.until(() => c.text().includes('no matches'), 'no matches');
  assert.equal(path(), '/katalog/movies?q=zzzzzz&sort=title');
  assert.equal(cards(c).length, 0);
  await c.click(c.button('clear filters'));
  await c.until(() => cards(c).length === 50, 'all again');
  assert.equal(path(), '/katalog/movies?sort=title');
  assert.equal(last(c).view, vars.view);
  await c.close();
});

test('K.C34: a poster carries a mark only where something is to be seen to, and is heard with it', async () => {
  const marks: Record<string, string> = { FAILED: 'failed', PARTLY_FAILED: 'partly failed', RUNNING: 'running', WAITING: 'waiting', FILE_GONE: 'file gone' };
  const by = new Map<string, { title: string; year: number | null; catalogStatus: string }>();
  const c = await open('/katalog/movies', async (a) => {
    const answer = await server.answer(a);
    for (const r of (answer.data as { titles?: { rows?: { id: string; title: string; year: number; catalogStatus: string }[] } })?.titles?.rows ?? []) by.set(r.id, r);
    return answer;
  });
  await c.click(c.button('posters'));
  await c.until(() => cards(c).length === 50);
  const seen = new Set<boolean>();
  for (const card of cards(c)) {
    const row = by.get(card.getAttribute('data-title')!)!;
    const mark = marks[row.catalogStatus] ?? null;
    seen.add(!!mark);
    assert.equal(card.querySelector('.kat__card-mark') ? c.text(card.querySelector('.kat__card-mark')).replace(/^\w+: /, '') : null, mark, `${row.title} ${row.catalogStatus}`);
    assert.equal(card.getAttribute('aria-label'), [row.title, row.year, mark].filter(Boolean).join(', '));
  }
  assert.equal(seen.size, 2, 'the page holds titles with a mark and without one');
  await c.close();
});

test('K.C34: a poster’s picture is loaded only once it comes near the viewport', async () => {
  const c = await open('/katalog/movies', async (a) => {
    const answer = await server.answer(a);
    for (const r of (answer.data as { titles?: { rows?: { id: string; posterUrl: string }[] } })?.titles?.rows ?? []) r.posterUrl = `/api/manage/artwork/${r.id}/poster`;
    return answer;
  });
  const watched: { el: Element; near: () => void }[] = [];
  globalThis.IntersectionObserver = class {
    private readonly say: (entries: { isIntersecting: boolean }[]) => void;
    constructor(say: (entries: { isIntersecting: boolean }[]) => void) {
      this.say = say;
    }
    observe(el: Element) {
      watched.push({ el, near: () => this.say([{ isIntersecting: true }]) });
    }
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
  const posters = () => c.fetched.filter((u) => u.endsWith('/poster'));
  const before = posters().length;
  await c.click(c.button('posters'));
  await c.until(() => cards(c).length === 50 && watched.filter((w) => w.el.className === 'kat__card-frame').length === 50, 'each frame watched');
  await sleep(30);
  assert.equal(posters().length, before, 'none while none is near');
  const first = watched.find((w) => w.el.closest('a.kat__card') === cards(c)[0])!;
  first.near();
  await c.until(() => posters().length === before + 1, 'the near one');
  assert.equal(posters().at(-1), `/api/manage/artwork/${cards(c)[0].getAttribute('data-title')}/poster`);
  await c.close();
});

test('K.C34: back from a title returns to the same place in the list, as table and as posters', async () => {
  for (const layout of ['table', 'posters'] as const) {
    const c = await open('/katalog/movies?sort=title');
    if (layout === 'posters') await c.click(c.button('posters'));
    else if (cards(c).length) await c.click(c.button('table'));
    await c.until(() => shown(c).length === 50);
    await c.click(c.button('show 50 more'));
    await c.until(() => shown(c).length === 100);
    content(c).scrollTop = 1234;
    content(c).dispatchEvent(new window.Event('scroll'));
    const href = shown(c)[70].getAttribute('href')!;
    const reads = () => c.requests(TITLES).length;
    for (const how of ['the button', 'the browser'] as const) {
      await c.click(shown(c).find((a) => a.getAttribute('href') === href));
      await c.until(() => window.location.pathname === `/katalog${href.replace('/katalog', '')}` && c.button('movies'), 'the title’s page');
      content(c).scrollTop = 0;
      const before = reads();
      if (how === 'the button') await c.click(c.button('movies'));
      else window.history.back();
      await c.until(() => shown(c).length === 100, `the 100 shown before, by ${how}`);
      await c.until(() => content(c).scrollTop === 1234, `the scroll, by ${how}`);
      await c.until(() => document.activeElement?.getAttribute('href') === href, `the focus on the title that was opened, by ${how}`);
      assert.equal(path(), '/katalog/movies?sort=title');
      await c.until(() => reads() > before, 'read again');
      assert.equal(last(c).first, 100, 'all that was shown, in one read');
    }
    // opened anew from the navigation, the list starts at its top
    await navTo(c, 'series');
    await c.until(() => heading(c) === 'series');
    await navTo(c, 'movies');
    await c.until(() => heading(c) === 'movies' && shown(c).length === 50, 'from the top');
    await c.close();
  }
});

test('K.C34: while a list is read nothing shows for 0.4 seconds, then that it is loading', async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const c = await openConsole('/katalog/movies', async (a) => {
    if (TITLES.test(a.query)) await held;
    return server.answer(a);
  });
  assert.ok(!c.text().includes('Loading the movies'));
  await c.until(() => c.find('[role="status"].nc-sr-only') && c.text().includes('Loading the movies'), 'said after a moment');
  release();
  await c.until(() => rows(c).length === 50);
  assert.ok(!c.text().includes('Loading the movies'));
  await c.close();
});

test('K.C34: a view that holds nothing says so with open scans, and one that matches nothing offers clear filters', async () => {
  for (const [view, none] of [
    ['movies', 'no movies yet'],
    ['series', 'no series yet'],
  ] as const) {
    const c = await openConsole(`/katalog/${view}`, empty.answer);
    await c.until(() => c.text().includes(none), none);
    assert.equal(c.find('a.kat__more-link')!.getAttribute('href'), '/katalog-manage/scans');
    assert.equal(c.text(c.find('a.kat__more-link')), 'open scans');
    await c.close();
  }
  const m = await openConsole('/katalog/series?q=zzzzzz', server.answer);
  await m.until(() => m.text().includes('no matches'), 'no matches');
  assert.ok(m.button('clear filters'));
  assert.ok(!m.text().includes('no series yet'));
  await m.close();
});

test('K.C34: a katalog-manager without the views: a view says it couldn’t load, with the reason, try again and details', async () => {
  for (const view of ['movies', 'series', 'other'] as const) {
    const c = await openConsole(`/katalog/${view}`, older.answer);
    const what = view === 'other' ? 'the titles' : `the ${view}`;
    await c.until(() => c.text().includes(`couldn’t load ${what}`), 'couldn’t load');
    assert.ok(c.text().includes('The server didn’t accept the request. Check for an app update.'));
    assert.ok(c.button('try again'));
    assert.ok(c.button(/details/), 'the server’s words under details');
    assert.equal(rows(c).length, 0);
    await c.close();
  }
});

test('K.C34: in a narrow box the views keep their switch, sort and download, and the posters stay', async () => {
  const c = await open('/katalog/series', server.answer, 390);
  assert.ok(c.button('table') && c.button('posters') && c.button(/download/));
  assert.deepEqual(c.all('option', c.field('sort')).map((o) => c.text(o)), ['added', 'title', 'year', 'seasons', 'episodes', 'missing', 'ready', 'files gone', 'size']);
  await c.click(c.button('posters'));
  await c.until(() => cards(c).length === 4);
  await c.close();
});

test('K.C34: by keyboard: the switch is in the toolbar, and a poster is one link', async () => {
  const c = await open('/katalog/series');
  await c.click(c.button('posters'));
  await c.until(() => cards(c).length === 4);
  const toolbar = c.find('[role="toolbar"]')!;
  assert.equal(toolbar.getAttribute('aria-label'), 'series');
  assert.ok(toolbar.contains(c.button('table')!) && toolbar.contains(c.button('posters')!));
  const stops = c.tabStops();
  for (const card of cards(c)) {
    assert.ok(stops.includes(card));
    assert.equal(card.querySelectorAll('a, button').length, 0);
  }
  await c.close();
});
