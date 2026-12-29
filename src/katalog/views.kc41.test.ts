import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// K.C41: the missing episodes in the views series and missing and on a series'
// page, driven against the harness's stand-in.

let server: Awaited<ReturnType<typeof standIn>>;
let big: Awaited<ReturnType<typeof standIn>>;
let nolists: Awaited<ReturnType<typeof standIn>>;
let plain: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  [server, big, nolists, plain] = await Promise.all([standIn('gaps'), standIn('gapsbig'), standIn('nolists'), standIn()]);
});
after(() => {
  server.stop();
  big.stop();
  nolists.stop();
  plain.stop();
});

type Answer = (a: Asked) => Answered | Promise<Answered>;
const path = () => window.location.pathname + window.location.search;
const columns = (c: Console) => c.all('.kat__listbox thead th').map((th) => c.text(th));
const links = (c: Console) => c.all('.kat__listbox tbody a');
const names = (c: Console) => links(c).map((a) => c.text(a));
const count = (c: Console) => c.text(c.find('.nc-filterbar__count'));
// the row's name is a header cell of its row
const cell = (c: Console, row: number, column: string) => c.text(c.all('.kat__listbox tbody tr')[row].querySelectorAll('th, td')[columns(c).indexOf(column)]);
const header = (c: Console, name: string) => c.all('.kat__listbox thead th button').find((b) => c.text(b) === name);
const facts = (c: Console) => c.all('.kat__facts-row .nc-facts__item, .kat__facts-row .nc-facts__list > div').map((f) => `${c.text(f.querySelector('.nc-facts__name'))}: ${c.text(f.querySelector('.nc-facts__value'))}`);
const seasonNames = (c: Console) => c.all('.kat__season-name').map((s) => c.text(s));
const seasonFacts = (c: Console, key: string) => c.all(`[data-season="${key}"] .kat__season-fact`).map((f) => c.text(f));
const openSeasons = (c: Console) => c.all('.kat__season-button[aria-expanded="true"] .kat__season-name').map((s) => c.text(s));
const lines = (c: Console, key: string) =>
  c.all(`[data-season="${key}"] .kat__episode`).map((e) => [e.tagName, c.text(e.querySelector('.kat__episode-number')), c.text(e.querySelector('.kat__episode-title')), c.text(e.querySelector('.kat__episode-length')), c.text(e.querySelector('.kat__episode-status .nc-status__text'))].join(' | '));

async function open(at: string, answer: Answer = server.answer, box?: number) {
  return openConsole(at, answer, box === undefined ? {} : { box });
}
async function list(at: string, answer: Answer = server.answer, box?: number) {
  const c = await open(at, answer, box);
  await c.until(() => links(c).length || c.all('a.kat__card').length, 'the rows');
  return c;
}
async function seriesPage(id: string, answer: Answer = server.answer, query = '') {
  const c = await open(`/katalog/item/${id}${query}`, answer);
  await c.until(() => c.find('.kat__season'), 'the seasons');
  return c;
}

test('K.C41: the view series has the column missing after episodes, “—” where unknown, and sorts by it on the server', async () => {
  const c = await list('/katalog/series?sort=title');
  assert.deepEqual(columns(c), ['title', 'year', 'seasons', 'episodes', 'missing', 'ready', 'files gone', 'size', 'match', 'status', 'added']);
  assert.deepEqual(names(c).map((n, i) => `${n} ${cell(c, i, 'missing')}`), [
    'Galdmere 2', 'Halvord 0', 'Marrow Creek 0', 'Ostrow Harbour 14', 'Pellam Bay 12', 'Quillfeather —', 'The Ressel Line 3', 'Tin Orchard —',
  ]);
  await c.click(header(c, 'missing'));
  await c.until(() => names(c)[0] === 'Ostrow Harbour', 'the most first');
  assert.equal(path(), '/katalog/series?sort=gaps');
  assert.deepEqual(names(c).slice(-2), ['Quillfeather', 'Tin Orchard']);
  await c.click(header(c, 'missing'));
  await c.until(() => names(c)[0] === 'Halvord', 'the fewest first');
  assert.equal(path(), '/katalog/series?sort=gaps&dir=asc');
  assert.deepEqual(names(c).slice(-2), ['Quillfeather', 'Tin Orchard'], 'unknown last either way');
  await c.close();
});

test('K.C41: the filter missing picks the series with a missing episode, those with none, or those unknown', async () => {
  const c = await list('/katalog/series?sort=title');
  const filter = c.field('missing');
  assert.deepEqual(Array.from(filter.querySelectorAll('option')).map((o) => o.textContent), ['all', 'yes', 'no', 'unknown']);
  for (const [value, expected, asked] of [
    ['some', ['Galdmere', 'Ostrow Harbour', 'Pellam Bay', 'The Ressel Line'], 'SOME'],
    ['none', ['Halvord', 'Marrow Creek'], 'NONE'],
    ['unknown', ['Quillfeather', 'Tin Orchard'], 'UNKNOWN'],
  ] as const) {
    await c.type(c.field('missing'), value);
    await c.until(() => names(c).join() === expected.join(), value);
    assert.equal(path(), `/katalog/series?gaps=${value}&sort=title`);
    assert.equal(c.requests(/query Titles\b/).at(-1)!.variables.gaps, asked);
    assert.equal(count(c), `${expected.length} of 8`);
  }
  await c.click(c.button('download CSV'));
  await c.until(() => c.fetched.length, 'the download');
  assert.match(c.fetched.at(-1)!, /titles\.csv\?gaps=UNKNOWN&view=SERIES&sort=TITLE&descending=false$/);
  await c.close();
});

test('K.C41: a poster has one mark: a status to be seen to first, else “missing 12”, which its name says', async () => {
  const c = await list('/katalog/series?sort=title');
  await c.click(c.button('posters'));
  await c.until(() => c.find('a.kat__card'), 'the posters');
  // textContent, not c.text(): a poster without a mark has no element to read
  const marks = c.all('a.kat__card').map((a) => `${a.getAttribute('aria-label')} / ${a.querySelector('.kat__card-mark .nc-status__text')?.textContent ?? ''}`);
  assert.deepEqual(marks, [
    'Galdmere, 2023, running / running',
    'Halvord, 2021 / ',
    'Marrow Creek, 2020 / ',
    'Ostrow Harbour, 2015, missing 14 / missing 14',
    'Pellam Bay, 2019, missing 12 / missing 12',
    'Quillfeather, 2012 / ',
    'The Ressel Line, 2017, files gone / files gone',
    'Tin Orchard, 2022 / ',
  ]);
  const mark = c.all('a.kat__card').find((a) => a.textContent?.includes('Pellam'))!.querySelector('.nc-status')!;
  assert.match(mark.className, /warning/);
  await c.click(c.button('table'));
  await c.close();
});

test('K.C41: a series’ head has missing after episodes and the episode list as its last fact', async () => {
  const c = await seriesPage('g1');
  assert.deepEqual(facts(c), [
    'seasons: 2', 'episodes: 12', 'missing: 12', 'ready: 12', 'files gone: 0', 'size: 61.8 GB', 'genres: Drama, Mystery', 'age: 12', 'episode list: 27 Dec 2026',
  ]);
  await c.close();
});

test('K.C41: every season of the list stands, “8 of 10” where it lacks some, “0 of 8” with nothing of it; the newest with an episode there is open', async () => {
  const c = await seriesPage('g1');
  assert.deepEqual(seasonNames(c), ['season 1', 'season 2', 'season 3']);
  assert.deepEqual(seasonFacts(c, '1'), ['episodes 8 of 10', 'ready 8', 'failed 0', 'files gone 0']);
  assert.deepEqual(seasonFacts(c, '2'), ['episodes 0 of 8']);
  assert.deepEqual(seasonFacts(c, '3'), ['episodes 4 of 6', 'ready 4', 'failed 0', 'files gone 0']);
  assert.deepEqual(openSeasons(c), ['season 3']);
  assert.deepEqual(lines(c, '3'), [
    'A | 1 | Return Crossing | 55 min | done',
    'A | 2 | The Pilot’s House | 50 min | done',
    'DIV | 3 | The Chart Room | 6 Dec 2026 | missing',
    'A | 4 | Fog Signal | 49 min | done',
    'A | 5 | Under the Pier | 51 min | done',
    'DIV | 6 | The Sluice Gate | 27 Dec 2026 | missing',
    'DIV | 7 | Slack Water | 3 Jan 2027 | not aired',
    'DIV | 8 | The Last Boat |  | not aired',
  ]);
  const absent = c.all('[data-season="3"] .kat__episode--absent');
  assert.ok(absent.every((row) => !row.closest('a') && !row.hasAttribute('tabindex') && !row.querySelector('img, a, button')), 'no link, no stop, no picture');
  assert.equal(c.tabStops().filter((el) => el.classList.contains('kat__episode')).length, 4);
  await c.click(c.button('expand all'));
  await c.until(() => lines(c, '2').length === 8, 'the season the library has nothing of');
  assert.equal(lines(c, '1').length, 10);
  await c.close();
});

test('K.C41: an address that names a season opens it, one the library has nothing of too', async () => {
  const c = await seriesPage('g1', server.answer, '?season=2');
  assert.deepEqual(openSeasons(c), ['season 2']);
  assert.equal(lines(c, '2')[0], 'DIV | 1 | After the Flood | 2 May 2021 | missing');
  await c.close();
});

test('K.C41: where the numbers differ, “—”, the reason, the episode “not listed” and no row or “of”', async () => {
  const c = await seriesPage('g8');
  assert.deepEqual(facts(c), ['seasons: 1', 'episodes: 6', 'missing: —', 'ready: 6', 'files gone: 0', 'size: 19.7 GB', 'genres: Drama', 'age: 12', 'episode list: numbers differ']);
  assert.deepEqual(seasonFacts(c, '1'), ['episodes 6', 'ready 6', 'failed 0', 'files gone 0']);
  assert.equal(c.all('.kat__episode--absent').length, 0);
  assert.deepEqual(c.all('.kat__episode').filter((e) => e.textContent?.includes('not listed')).map((e) => c.text(e.querySelector('.kat__episode-title'))), ['Harvest Home not listed']);
  await c.close();
  const q = await seriesPage('g6');
  assert.ok(facts(q).includes('missing: —') && facts(q).includes('episode list: not matched'));
  await q.close();
});

test('K.C41: the view missing lists every missing episode, the newest aired first, 50 rows at a time', async () => {
  const c = await list('/katalog/missing');
  assert.equal(c.text(c.find('.kat__view h2')), 'missing');
  assert.deepEqual(c.all('.nc-sidenav__name').map((n) => c.text(n)).slice(0, 3), ['movies', 'series', 'missing']);
  assert.equal(document.title, 'missing · catalog · zaentrum');
  assert.deepEqual(columns(c), ['series', 'episode', 'title', 'aired']);
  assert.equal(count(c), '31');
  assert.equal(names(c).length, 31);
  assert.deepEqual([names(c)[0], cell(c, 0, 'episode'), cell(c, 0, 'title')], ['Pellam Bay', 'S03E06', 'The Sluice Gate']);
  assert.match(cell(c, 0, 'aired'), /^27 dec 2026/i);
  assert.equal(c.find('input[type="search"], .nc-filterbar input')!.getAttribute('placeholder'), 'search missing episodes');
  assert.equal(c.text(c.find('.kat__unknown')), 'series unknown 2');
  const unknown = c.find('.kat__unknown a')!;
  assert.equal(unknown.getAttribute('href'), '/katalog/series?gaps=unknown');
  assert.equal(unknown.getAttribute('aria-label'), 'series unknown 2');
  await c.click(header(c, 'series'));
  await c.until(() => names(c)[0] === 'Galdmere', 'by series');
  assert.equal(path(), '/katalog/missing?sort=series');
  assert.deepEqual([cell(c, 0, 'episode'), cell(c, 1, 'episode')], ['S02E09', 'S02E10']);
  await c.click(c.button('download CSV'));
  await c.until(() => c.fetched.length, 'the download');
  assert.match(c.fetched.at(-1)!, /gaps\.csv\?sort=SERIES&descending=false$/);
  await c.close();
});

test('K.C41: the search finds a series’ or an episode’s title, the filter library a library’s series', async () => {
  const c = await list('/katalog/missing?q=weir');
  assert.deepEqual([names(c), cell(c, 0, 'title'), count(c)], [['Pellam Bay'], 'The Weir', '1 of 31']);
  await c.type(c.find('.nc-filterbar input') as HTMLInputElement, 'no such thing');
  await c.until(() => c.text(c.find('.kat__listbox')).includes('no matches'), 'no matches');
  assert.ok(c.button('clear filters'));
  await c.click(c.button('clear filters'));
  await c.until(() => names(c).length === 31, 'all again');
  await c.type(c.field('library'), 'archive');
  await c.until(() => names(c).length === 14, 'the archive’s');
  assert.equal(path(), '/katalog/missing?library=archive');
  assert.equal(c.text(c.find('.kat__unknown')), 'series unknown 0');
  assert.equal(c.find('.kat__unknown a'), null, 'at 0 it is no link');
  await c.click(c.button('download CSV'));
  await c.until(() => c.fetched.length, 'the download');
  assert.match(c.fetched.at(-1)!, /gaps\.csv\?library=archive&sort=AIRED&descending=true$/);
  await c.close();
});

test('K.C41: a row leads to its series with the season open, and back the list is as it was left', async () => {
  const c = await list('/katalog/missing?sort=series');
  const row = links(c).findIndex((a) => c.text(a) === 'Pellam Bay');
  assert.equal(links(c)[row].getAttribute('href'), '/katalog/item/g1?season=1');
  await c.click(links(c)[row]);
  await c.until(() => c.find('.kat__season'), 'the series’ page');
  assert.equal(path(), '/katalog/item/g1?season=1');
  assert.deepEqual(openSeasons(c), ['season 1']);
  const reads = c.requests(/query Missing\b/).length;
  await (c.exports.act as (f: () => unknown) => Promise<void>)(() => window.history.back());
  await c.until(() => links(c).length === 31, 'the list again');
  assert.equal(path(), '/katalog/missing?sort=series');
  await c.until(() => document.activeElement === links(c)[row], 'the row opened, in focus');
  await c.until(() => c.requests(/query Missing\b/).length > reads, 'read again in place');
  await c.close();
});

test('K.C41: in a narrow box the sort of the folded column is picked beside the toolbar', async () => {
  const c = await list('/katalog/missing', server.answer, 400);
  const sort = c.field('sort');
  assert.deepEqual(Array.from(sort.querySelectorAll('option')).map((o) => o.textContent), ['aired', 'series']);
  await c.type(sort, 'series');
  await c.until(() => path() === '/katalog/missing?sort=series', 'by series');
  await c.close();
  const wide = await list('/katalog/missing', server.answer, 900);
  assert.equal(wide.find('.kat__sort'), null);
  await wide.close();
});

test('K.C41: with nothing missing the view says so, and the series unknown still lead to them', async () => {
  const c = await open('/katalog/missing', plain.answer);
  await c.until(() => c.text(c.find('.kat__listbox')).includes('no missing episodes'), 'nothing missing');
  assert.equal(c.text(c.find('.kat__unknown')), 'series unknown 4');
  assert.ok((c.button('download CSV') as HTMLButtonElement).disabled);
  await c.close();
});

test('K.C41: a katalog-manager without the episode lists: the view series and a series’ page open as they did', async () => {
  const c = await list('/katalog/series?gaps=some&sort=gaps', nolists.answer);
  await c.until(() => names(c).length === 4, 'the four series');
  assert.deepEqual(columns(c), ['title', 'year', 'seasons', 'episodes', 'ready', 'files gone', 'size', 'match', 'status', 'added']);
  assert.ok(!c.all('label').some((l) => c.text(l) === 'missing'), 'no filter missing');
  assert.equal(c.find('.nc-banner'), null);
  await c.close();
  const s = await seriesPage('s1', nolists.answer);
  assert.ok(!facts(s).some((f) => f.startsWith('missing') || f.startsWith('episode list')), facts(s).join());
  assert.deepEqual(seasonNames(s), ['season 1', 'season 2']);
  await s.close();
  const m = await open('/katalog/missing', nolists.answer);
  await m.until(() => m.text().includes('couldn’t load the missing episodes'), 'it says so');
  await m.close();
});

test('K.C41: a season of 1,000 episodes, half of them missing, stands whole', async () => {
  const c = await seriesPage('b1', big.answer);
  assert.deepEqual(seasonFacts(c, '1')[0], 'episodes 500 of 1,000');
  await c.until(() => c.all('.kat__episode').length === 1000, 'every row');
  assert.equal(c.all('.kat__episode--absent').length, 500);
  assert.ok(facts(c).includes('missing: 500'));
  await c.close();
});

test('K.C41: 40 seasons, those with nothing there among them', async () => {
  const c = await seriesPage('b2', big.answer);
  assert.equal(seasonNames(c).length, 40);
  assert.deepEqual(seasonFacts(c, '5'), ['episodes 0 of 3']);
  assert.deepEqual(openSeasons(c), ['season 39'], 'the highest with an episode there, not season 40');
  await c.close();
});

test('K.C41: a series without an episode shows the seasons of its list; an episode without a title reads “—”, without a day none', async () => {
  const c = await seriesPage('b4', big.answer);
  assert.deepEqual(seasonNames(c), ['season 1', 'season 2']);
  assert.deepEqual([seasonFacts(c, '1'), seasonFacts(c, '2')], [['episodes 0 of 1'], ['episodes not aired']]);
  assert.ok(!c.text().includes('no episodes'));
  assert.deepEqual(openSeasons(c), ['season 1']);
  await c.close();
  const n = await seriesPage('b3', big.answer);
  assert.deepEqual(lines(n, '1').slice(2), ['DIV | 3 | — | 12 May 2011 | missing', 'DIV | 4 | — |  | not aired']);
  await n.close();
});

test('K.C41: the view missing reads on past 50 rows', async () => {
  const c = await list('/katalog/missing', big.answer);
  assert.equal(names(c).length, 50);
  assert.match(c.text(c.find('.kat__more span')), /^50 of [\d,]+$/);
  await c.click(c.button('show 50 more'));
  await c.until(() => names(c).length === 100, 'the next page');
  await c.close();
});

const reads = (c: Console) => c.requests(/query Missing\b/);

test('K.C41: where the server refuses the cursor, the view missing reads from the top', async () => {
  const c = await list('/katalog/missing', (a) =>
    /query Missing\b/.test(a.query) && a.variables.after ? { errors: [{ message: 'after is a cursor of another order', extensions: { code: 'BAD_CURSOR' } }] } : big.answer(a),
  );
  await c.click(c.button('show 50 more'));
  await c.until(() => names(c).length === 100, 'the next rows');
  await c.close();
});

test('K.C41: a library in the address is asked once the libraries say it is one; one the catalog doesn’t have is none', async () => {
  const c = await list('/katalog/missing?library=nosuch');
  assert.equal(names(c).length, 31);
  assert.deepEqual(reads(c).map((a) => a.variables.library), [null]);
  await c.close();
});

test('K.C41: series unknown leads to them in the library that is picked', async () => {
  const c = await list('/katalog/missing?library=shows');
  assert.equal(c.find('.kat__unknown a')!.getAttribute('href'), '/katalog/series?library=shows&gaps=unknown');
  await c.close();
});

test('K.C41: the view missing asks for a search once the typing stops, and its CSV carries it', async () => {
  const c = await list('/katalog/missing');
  const searches = () => reads(c).map((a) => a.variables.search).filter(Boolean);
  const input = c.find('.nc-filterbar input') as HTMLInputElement;
  await c.type(input, 'wei');
  await (c.exports.act as (f: () => unknown) => Promise<void>)(() => new Promise((r) => setTimeout(r, 50)));
  assert.deepEqual(searches(), [], 'not while it is typed');
  await c.type(input, 'weir');
  await c.until(() => names(c).length === 1, 'the one found');
  assert.deepEqual(searches(), ['weir']);
  await c.click(c.button('download CSV'));
  await c.until(() => c.fetched.length, 'the download');
  assert.match(c.fetched.at(-1)!, /gaps\.csv\?search=weir&sort=AIRED&descending=true$/);
  await c.close();
});

test('K.C41: a catalog event reads the view missing again', async () => {
  const c = await list('/katalog/missing');
  await c.until(() => c.streams(), 'the live stream');
  const before = reads(c).length;
  await c.note({ type: 'catalog.updated' });
  await c.until(() => reads(c).length > before, 'read again');
  await c.close();
});

test('K.C41: a series with nothing missing has “missing 0” in its head', async () => {
  const c = await seriesPage('g2');
  assert.ok(facts(c).includes('missing: 0'), facts(c).join());
  await c.close();
});

test('K.C41: without the episode lists a sort by missing in the address is the sort by added, none is offered, and the refusal is remembered', async () => {
  const c = await list('/katalog/series?sort=gaps', nolists.answer);
  assert.equal(c.text(c.find('.kat__listbox thead th[aria-sort="descending"]')), 'added');
  await c.click(header(c, 'title'));
  await c.until(() => c.requests(/query Titles\b/).some((a) => a.variables.sort === 'TITLE'), 'by title');
  assert.equal(c.requests(/\bgapCount\b/).length, 1, 'the lists are asked for once');
  await c.close();
  const n = await list('/katalog/series', nolists.answer, 400);
  const offered = Array.from(n.field('sort').querySelectorAll('option')).map((o) => o.textContent);
  assert.ok(offered.includes('title') && !offered.includes('missing'), offered.join());
  await n.close();
});

test('K.C41: a series without an episode, opened with a season named, has that season brought into view', async () => {
  const seen: (string | null)[] = [];
  const c = await openConsole('/katalog/item/b4?season=2', big.answer, {
    before: () => {
      window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
        seen.push(this.getAttribute('data-season'));
      };
    },
  });
  await c.until(() => seen.includes('2'), 'season 2 in view');
  await c.close();
});
