import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';
import { readEpisodes, type Episode } from './series.ts';

// Coming back to a page, a page after a delete, reading again while a page is
// open, and what the address keeps: the console driven against the harness's
// stand-in (K.C34, K.C35).

let server: Awaited<ReturnType<typeof standIn>>;
let noviews: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  [server, noviews] = await Promise.all([standIn(), standIn('noviews')]);
});
after(() => {
  server.stop();
  noviews.stop();
});

type Answer = (a: Asked) => Answered | Promise<Answered>;

const EPISODES = /query SeriesEpisodes\b/;
const ITEM = /query Item\b/;
const TITLES = /query Titles\b/;
const OTHER = /titles\(view: OTHER, first: 1\)/;
const DELETE = /\bdeleteItem\(/;

const path = () => window.location.pathname + window.location.search;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const headers = (c: Console) => c.all('.kat__season-button');
const openOnes = (c: Console) => c.all('.kat__season-button[aria-expanded="true"] .kat__season-name').map((n) => c.text(n));
const titles = (c: Console) => c.all('.kat__episode-title').map((n) => c.text(n));
const content = (c: Console) => c.find('.nc-applayout__content')!;
const shown = (c: Console) => c.all('a.kat__card, .kat__listbox tbody a');
const navTo = (c: Console, name: string) => c.click(c.all('.nc-sidenav__view').find((v) => c.text(v.querySelector('.nc-sidenav__name')) === name));
// never an element to assert.equal: its failure would print the whole DOM
const focused = () => document.activeElement as HTMLElement | null;
const onNotice = () => !!focused()?.classList.contains('kat__notice-box');

function scrollTo(c: Console, to: number) {
  content(c).scrollTop = to;
  content(c).dispatchEvent(new window.Event('scroll'));
}

// what the page asks to be brought into view
function intoView(seen: string[]) {
  return () => {
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      seen.push(this.dataset.season !== undefined ? `season ${this.dataset.season}` : this.className);
    };
  };
}

const deleted = (id: string): Answered => ({
  data: { deleteItem: { itemId: id, deleted: true, itemsRemoved: 1, filesRemoved: 0, packagesRemoved: 0, errors: [], onlyCopies: [] } },
});
const deleting = (id: string): Answer => (a) => (DELETE.test(a.query) ? deleted(id) : server.answer(a));

async function sendDelete(c: Console) {
  await c.click(c.button('delete'));
  await c.until(() => c.dialog() && !c.find('.nc-spinner', c.dialog()!), 'what goes');
  await c.click(c.button(/^delete/, c.find('.nc-modal__footer', c.dialog()!)!));
}

async function series(at = '/katalog/item/s1', answer: Answer = server.answer, opts: { before?: () => void } = {}) {
  const c = await openConsole(at, answer, opts);
  await c.until(() => headers(c).length, 'the seasons');
  return c;
}

test('K.C35: after an episode is deleted the series’ page starts at its top, the season open and the notice in focus', async () => {
  const seen: string[] = [];
  const c = await openConsole('/katalog/item/s1e1', deleting('s1e1'), { before: intoView(seen) });
  await c.until(() => c.button('delete'), 'the episode');
  await sendDelete(c);
  await c.until(() => path() === '/katalog/item/s1?season=2' && headers(c).length, 'the series');
  await c.until(onNotice, 'the focus on what was deleted');
  assert.deepEqual(openOnes(c), ['season 2']);
  assert.deepEqual(seen, [], 'nothing pushes the notice out of view');
  assert.equal(content(c).scrollTop, 0);
  await c.close();
});

test('K.C34: after a title is deleted the list starts at its top, its filters kept and the notice in focus', async () => {
  for (const layout of ['table', 'posters'] as const) {
    let id = '';
    const c = await openConsole('/katalog/movies?sort=title', (a) => (DELETE.test(a.query) ? deleted(id) : server.answer(a)));
    await c.until(() => shown(c).length === 50, 'the movies');
    await c.click(c.button(layout));
    await c.until(() => shown(c).length === 50 && !!c.find(layout === 'posters' ? 'a.kat__card' : 'tbody a'), layout);
    scrollTo(c, 900);
    const title = shown(c)[20];
    id = title.getAttribute('data-title')!;
    await c.click(title);
    await c.until(() => c.button('delete'), 'the movie');
    await sendDelete(c);
    await c.until(() => path() === '/katalog/movies?sort=title' && shown(c).length, 'the list');
    await c.until(onNotice, 'the focus on what was deleted');
    await sleep(30);
    assert.equal(content(c).scrollTop, 0, layout);
    assert.ok(onNotice(), 'the focus stays there');
    await c.close();
  }
});

test('K.C35: back from an episode the series’ page is as it was left, by the browser and by the way back', async () => {
  const c = await series();
  await c.click(headers(c)[0]);
  assert.deepEqual(openOnes(c), ['season 1', 'season 2']);
  scrollTo(c, 640);
  const href = c.all('a.kat__episode')[1].getAttribute('href')!;
  for (const how of ['the browser', 'the way back'] as const) {
    await c.click(c.all('a.kat__episode').find((a) => a.getAttribute('href') === href));
    await c.until(() => c.find('.kat__episode-nav'), 'the episode');
    if (how === 'the browser') window.history.back();
    else await c.click(c.button('Pellam Bay'));
    await c.until(() => headers(c).length, `the series, by ${how}`);
    await c.until(() => content(c).scrollTop === 640, `the scroll, by ${how}`);
    await c.until(() => focused()?.getAttribute('href') === href, `the focus on the episode that was opened, by ${how}`);
    assert.deepEqual(openOnes(c), ['season 1', 'season 2'], how);
  }
  // visited anew it opens the one season again, at its top
  await navTo(c, 'series');
  await c.until(() => shown(c).length === 4, 'the list');
  await c.click(shown(c).find((a) => c.text(a) === 'Pellam Bay'));
  await c.until(() => headers(c).length, 'the series');
  assert.deepEqual(openOnes(c), ['season 2']);
  assert.equal(content(c).scrollTop, 0);
  await c.close();
});

test('K.C35: a page come back to holds the poster’s room while the poster loads again', async () => {
  // the artwork: a series' poster that is there, one that is not, or one that is late
  let artwork: 'there' | 'none' | 'late' = 'there';
  const posters = () => {
    const rest = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).endsWith('/poster')) return rest(input, init);
      if (artwork === 'late') return new Promise<Response>(() => {});
      return artwork === 'none' ? new Response('', { status: 404 }) : new Response('x', { headers: { 'Content-Type': 'image/png' } });
    }) as typeof fetch;
  };
  const answer: Answer = async (a) => {
    const r = await server.answer(a);
    const item = (r.data as { item?: { id: string; posterUrl?: string | null } } | undefined)?.item;
    if (item && ITEM.test(a.query)) item.posterUrl = `/api/manage/artwork/${item.id}/poster`;
    return r;
  };
  for (const has of [true, false]) {
    artwork = has ? 'there' : 'none';
    const c = await series('/katalog/item/s1', answer, { before: posters });
    await sleep(30);
    assert.equal(!!c.find('.kat__obj-poster img'), has);
    await c.click(c.all('a.kat__episode')[0]);
    await c.until(() => c.find('.kat__episode-nav'), 'the episode');
    artwork = 'late';
    window.history.back();
    await c.until(() => headers(c).length, 'the series');
    assert.equal(!!c.find('.kat__obj-poster'), has, has ? 'its room is held' : 'no empty box where there is none');
    await c.close();
  }
});

test('K.C35: ?season= brings its season into view and ?tab= the series’ tabs', async () => {
  const seasons: string[] = [];
  const a = await series('/katalog/item/s1?season=2', server.answer, { before: intoView(seasons) });
  assert.deepEqual(seasons, ['season 2']);
  await a.close();
  const tabs: string[] = [];
  const b = await series('/katalog/item/s1?tab=steps', server.answer, { before: intoView(tabs) });
  assert.deepEqual(tabs, ['kat__series-own']);
  await b.close();
});

test('K.C35: another tab keeps the season in the address', async () => {
  const c = await series('/katalog/item/s1?season=2');
  await c.click(c.button(/^steps/));
  assert.equal(path(), '/katalog/item/s1?tab=steps&season=2');
  await c.close();
});

test('K.C34: the list’s search and filters are kept from one title to another', async () => {
  const c = await openConsole('/katalog/series?q=Pell', server.answer);
  await c.until(() => shown(c).length === 1, 'the one series');
  await c.click(shown(c)[0]);
  await c.until(() => headers(c).length, 'its page');
  await c.click(c.all('a.kat__episode')[0]);
  await c.until(() => c.find('.kat__episode-nav'), 'an episode');
  await c.click(c.button(/^next/));
  await c.until(() => c.button(/^previous/), 'the next one');
  await c.click(c.button('Pellam Bay'));
  await c.until(() => headers(c).length, 'the series');
  await c.click(c.button('series'));
  await c.until(() => shown(c).length, 'the list');
  assert.equal(path(), '/katalog/series?q=Pell');
  await c.close();
});

test('K.C35: a series’ and an episode’s page read again as the catalog changes, and a movie’s page opens no stream of its own', async () => {
  for (const [at, streams] of [
    ['/katalog/item/s1', 4],
    ['/katalog/item/s1e1', 3],
    ['/katalog/item/m001', 2],
  ] as const) {
    const c = await openConsole(at, server.answer);
    await c.until(() => c.find('h1'), at);
    await sleep(30);
    // the navigation's own and what the title waits for; a series' and an
    // episode's page has its own, a series' seasons one more
    assert.equal(c.streams(), streams, at);
    const reads = c.requests(ITEM).length;
    await c.note({ type: 'catalog.updated' });
    if (streams > 2) await c.until(() => c.requests(ITEM).length > reads, `${at} read again`);
    await c.close();
  }
});

test('K.C34: how many titles other holds is read again as the catalog changes', async () => {
  const c = await openConsole('/katalog/movies', server.answer);
  await c.until(() => shown(c).length && c.requests(OTHER).length === 1, 'counted');
  await c.note({ type: 'catalog.updated' });
  await c.until(() => c.requests(OTHER).length === 2, 'counted again');
  await c.close();
});

test('K.C35: an older answer of the episodes that comes late does not take the place of a newer one', async () => {
  let reads = 0;
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const c = await series('/katalog/item/s1', async (a) => {
    const r = await server.answer(a);
    if (!EPISODES.test(a.query)) return r;
    const n = ++reads;
    if (n === 1) return r;
    if (n === 2) await held;
    const { episodes } = r.data as { episodes: Episode[] };
    return { data: { episodes: episodes.map((e) => ({ ...e, title: `${e.title} ${n === 2 ? 'old' : 'new'}` })) } };
  });
  await c.note({ type: 'catalog.updated' });
  await c.until(() => reads === 2, 'the first reading again');
  await c.note({ type: 'catalog.updated' });
  await c.until(() => titles(c).every((t) => t.endsWith(' new')), 'the newer answer');
  release();
  await sleep(50);
  await c.until(() => true);
  assert.ok(titles(c).every((t) => t.endsWith(' new')), titles(c).join(', '));
  await c.close();
});

test('K.C35: where the seasons can’t be read again they stay, with a banner that says so', async () => {
  let down = false;
  const c = await series('/katalog/item/s1', (a) => (EPISODES.test(a.query) && down ? { status: 502 } : server.answer(a)));
  down = true;
  await c.note({ type: 'catalog.updated' });
  await c.until(() => /couldn’t refresh the list/i.test(c.text()), 'the banner');
  assert.equal(headers(c).length, 2);
  await c.close();
});

test('K.C35: a katalog-manager with the fields’ sources and without the views still shows a title, with its sources', async () => {
  const c = await openConsole('/katalog/item/m001', noviews.answer);
  await c.until(() => c.find('h1'), 'the title');
  assert.ok(!c.text().includes('couldn’t load'), 'no page of an error');
  assert.ok(c.text().includes('sort title'), 'the fields’ sources');
  const last = c.requests(ITEM).at(-1)!.query;
  assert.ok(last.includes('fieldSources') && !last.includes('catalogStatus'), 'asked again without the views alone');
  await c.close();
});

test('K.C34: the posters say they are busy while they are read again, and a season’s list has the season’s name', async () => {
  let hold = false;
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const c = await openConsole('/katalog/series', async (a) => {
    if (hold && TITLES.test(a.query)) await held;
    return server.answer(a);
  });
  await c.until(() => shown(c).length, 'the series');
  await c.click(c.button('posters'));
  await c.until(() => c.find('.kat__posters'), 'posters');
  hold = true;
  await c.note({ type: 'catalog.updated' });
  await c.until(() => c.find('.kat__posters')!.getAttribute('aria-busy') === 'true', 'busy');
  release();
  await c.until(() => !c.find('.kat__posters')!.getAttribute('aria-busy'), 'done');
  await c.close();
  const s = await series();
  assert.equal(s.find('ul.kat__episodes')!.getAttribute('aria-label'), 'season 2');
  await s.close();
});

test('K.C35: the series’ page reads the episodes once more where they are not as many as the series has', async () => {
  let reads = 0;
  const c = await series('/katalog/item/s1', async (a) => {
    const r = await server.answer(a);
    if (!EPISODES.test(a.query) || ++reads > 1) return r;
    const { episodes } = r.data as { episodes: Episode[] };
    // one twice, another missed: what a page read after an episode was added holds
    return { data: { episodes: [...episodes.slice(0, -1), episodes[0]] } };
  });
  assert.equal(reads, 2);
  assert.deepEqual(c.all('.kat__season-fact', headers(c)[1]).map((f) => c.text(f))[0], 'episodes 4');
  await c.close();
});

test('K.C35: each episode once, and all of them read once more at most where the number differs', async () => {
  const episode = (n: number) => ({ id: `e${n}` }) as Episode;
  const many = Array.from({ length: 201 }, (_, n) => episode(n));
  const offsets: number[] = [];
  // an episode was added between the two pages: the last of the first comes again
  const shifted = await readEpisodes(async (offset) => {
    offsets.push(offset);
    return offset === 0 ? many.slice(0, 200) : [many[199], many[200]];
  }, 202);
  assert.equal(shifted.length, 201, 'no episode twice');
  assert.deepEqual(offsets, [0, 200, 0, 200], 'read once more, and only once');
  offsets.length = 0;
  for (const total of [201, null]) {
    offsets.length = 0;
    const all = await readEpisodes(async (offset) => (offsets.push(offset), many.slice(offset, offset + 200)), total);
    assert.equal(all.length, 201);
    assert.deepEqual(offsets, [0, 200], `once, for ${total}`);
  }
});

test('K.C34: a poster’s mark may stand on two lines, so none is cut', () => {
  const css = readFileSync(new URL('./katalog.css', import.meta.url), 'utf8');
  assert.match(css, /\.kat__card-mark > \* \{\s*white-space: normal;/);
});
