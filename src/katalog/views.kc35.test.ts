import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// K.C35: a series on one page, and an episode with its way back and on, driven
// against the harness's stand-in.

let server: Awaited<ReturnType<typeof standIn>>;
let long: Awaited<ReturnType<typeof standIn>>;
let older: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  [server, long, older] = await Promise.all([standIn(), standIn('longseries'), standIn('old')]);
});
after(() => {
  server.stop();
  long.stop();
  older.stop();
});

const EPISODES = /query SeriesEpisodes\b/;
const ITEM = /query Item\b/;
const headers = (c: Console) => c.all('.kat__season-button');
const names = (c: Console) => c.all('.kat__season-name').map((n) => c.text(n));
const openOnes = (c: Console) => c.all('.kat__season-button[aria-expanded="true"] .kat__season-name').map((n) => c.text(n));
const lines = (c: Console) => c.all('a.kat__episode');
const titles = (c: Console) => c.all('.kat__episode-title').map((n) => c.text(n));
const factsOf = (c: Console, season: number) => c.all('.kat__season-fact', headers(c)[season]).map((f) => c.text(f));
const head = (c: Console) => c.text(c.find('.kat__facts-row'));
const path = () => window.location.pathname + window.location.search;
// the heading without its chevron
const h1 = (c: Console) => c.text(c.find('h1')).replace(/^>\s*/, '');
const tabs = (c: Console) => c.all('[role="tab"]').map((t) => c.text(t).replace(/\s*\d+$/, ''));
const selected = (c: Console) => c.text(c.find('[role="tab"][aria-selected="true"]'));

async function series(at = '/katalog/item/s1', answer: (a: Asked) => Answered | Promise<Answered> = server.answer) {
  const c = await openConsole(at, answer);
  await c.until(() => headers(c).length, 'the seasons');
  return c;
}

async function episode(id: string, answer: (a: Asked) => Answered | Promise<Answered> = server.answer) {
  const c = await openConsole(`/katalog/item/${id}`, answer);
  await c.until(() => c.find('.kat__episode-nav'), 'the episode’s page');
  return c;
}

test('K.C35: a series’ head has its numbers, its genres and its age', async () => {
  const c = await series();
  for (const fact of ['seasons2', 'episodes8', 'ready', 'files gone1', 'size12', 'genresDrama, Mystery', 'age12']) {
    assert.ok(head(c).replace(/\s*:\s*/g, '').replace(/(seasons|episodes|ready|files gone|size|genres|age) /g, '$1').includes(fact), `${fact} in ${head(c)}`);
  }
  assert.ok(c.button('series'), 'the way back is named by the view');
  await c.close();
});

test('K.C35: every season with its numbers, one open at first: the first with something wrong', async () => {
  const c = await series();
  assert.deepEqual(names(c), ['season 1', 'season 2']);
  assert.deepEqual(openOnes(c), ['season 2']);
  assert.deepEqual(factsOf(c, 1), ['episodes 4', 'ready 1', 'failed 2', 'files gone 1']);
  assert.equal(lines(c).length, 4);
  assert.deepEqual(titles(c), ['Episode 2', 'Episode 4', 'Episode 6', 'Episode 8']);
  const first = lines(c)[0];
  assert.equal(first.getAttribute('href'), '/katalog/item/s1e1');
  assert.equal(c.text(first.querySelector('.kat__episode-number')), '1');
  assert.equal(c.text(first.querySelector('.kat__episode-length')), '41 min');
  assert.ok(c.text(first.querySelector('.kat__episode-status')).includes('failed'));
  await c.close();
});

test('K.C35: no season and specials stand last, and ?season= opens the season it names', async () => {
  const c = await series('/katalog/item/s3');
  assert.deepEqual(names(c), ['season 1', 'no season', 'specials']);
  await c.close();
  for (const [named, season, lead] of [
    ['0', 'specials', 'Before the Line'],
    ['none', 'no season', 'Unplaced'],
    ['1', 'season 1', 'Episode 1'],
  ]) {
    const s = await series(`/katalog/item/s3?season=${named}`);
    assert.deepEqual(openOnes(s), [season], `season=${named}`);
    assert.equal(titles(s)[0], lead);
    await s.close();
  }
});

test('K.C35: a season’s header is a button that says whether it is open; expand all and collapse all', async () => {
  const c = await series();
  for (const b of headers(c)) {
    assert.equal(b.tagName, 'BUTTON');
    assert.equal(b.parentElement!.tagName, 'H3');
    assert.ok(document.getElementById(b.getAttribute('aria-controls')!), 'what it opens is on the page');
    assert.ok(c.tabStops().includes(b));
  }
  await c.click(headers(c)[0]);
  assert.deepEqual(openOnes(c), ['season 1', 'season 2']);
  await c.click(headers(c)[1]);
  assert.deepEqual(openOnes(c), ['season 1']);
  await c.click(c.button('expand all'));
  assert.equal(lines(c).length, 8);
  await c.click(c.button('collapse all'));
  assert.deepEqual(openOnes(c), []);
  assert.equal(lines(c).length, 0);
  await c.close();
});

test('K.C35: reading again keeps what was opened and closed', async () => {
  // the second reading names the episodes anew, so its arrival shows
  let again = false;
  const c = await series('/katalog/item/s1', async (a) => {
    const r = await server.answer(a);
    if (!again || !EPISODES.test(a.query)) return r;
    const { episodes } = r.data as { episodes: { title: string }[] };
    return { data: { episodes: episodes.map((e) => ({ ...e, title: `${e.title}, read again` })) } };
  });
  await c.click(headers(c)[0]);
  await c.click(headers(c)[1]);
  again = true;
  await c.note({ type: 'catalog.updated' });
  await c.until(() => titles(c).some((t) => t.endsWith(', read again')), 'read again');
  assert.deepEqual(openOnes(c), ['season 1']);
  await c.close();
});

test('K.C35: more than 200 episodes are all read, 200 at a time', async () => {
  const c = await series('/katalog/item/s1', long.answer);
  assert.deepEqual(c.requests(EPISODES).map((a) => a.variables.offset), [0, 200, 400]);
  assert.deepEqual([factsOf(c, 0)[0], factsOf(c, 1)[0]], ['episodes 225', 'episodes 225']);
  await c.click(c.button('expand all'));
  assert.equal(lines(c).length, 450);
  await c.close();
});

test('K.C35: a series without an episode says no episodes', async () => {
  const c = await openConsole('/katalog/item/s4', server.answer);
  await c.until(() => c.text().includes('no episodes'), 'no episodes');
  assert.equal(headers(c).length, 0);
  assert.ok(!c.button('expand all'));
  await c.close();
});

test('K.C35: episodes that can’t be read say so with try again', async () => {
  let down = true;
  const c = await openConsole('/katalog/item/s1', (a) => (EPISODES.test(a.query) && down ? { status: 502 } : server.answer(a)));
  await c.until(() => c.text().includes('couldn’t load the episodes'), 'couldn’t load');
  down = false;
  await c.click(c.button('try again'));
  await c.until(() => headers(c).length === 2, 'the seasons');
  await c.close();
});

test('K.C35: the series’ own tabs stand under its seasons, without a tab episodes, and ?tab= names one', async () => {
  const c = await series('/katalog/item/s1?tab=cast');
  assert.ok(!tabs(c).includes('episodes'));
  assert.ok(tabs(c).includes('overview') && tabs(c).includes('cast'));
  assert.ok(selected(c).startsWith('cast'));
  const box = c.find('.kat__seasons')!;
  assert.ok(box.compareDocumentPosition(c.find('[role="tablist"]')!) & Node.DOCUMENT_POSITION_FOLLOWING, 'seasons first');
  assert.equal(c.text(c.find('.kat__series-own h2')), 'series');
  await c.click(c.button(/^steps/));
  assert.equal(path(), '/katalog/item/s1?tab=steps');
  await c.close();
  const old = await series('/katalog/item/s1?tab=episodes');
  assert.ok(selected(old).startsWith('overview'));
  await old.close();
});

test('K.C35: details moves to the series’ tabs and puts the focus there', async () => {
  const c = await series();
  await c.click(c.button(/^details/));
  // never an element to assert.equal: its failure would print the whole DOM
  await c.until(() => document.activeElement === c.find('[role="tab"][aria-selected="true"]'), `the focus on the tab, not on ${document.activeElement?.outerHTML.slice(0, 120)}`);
  await c.close();
});

test('K.C35: an episode’s page leads back to its series, and to its season with that season open', async () => {
  const c = await episode('s1e1');
  assert.equal(h1(c), 'Episode 2');
  const way = c.all('.kat__way-back button').map((b) => c.text(b));
  assert.deepEqual(way, ['Pellam Bay', 'season 2']);
  assert.ok(c.text().includes('S02E01'), 'its place');
  // the design system lowercases a badge and a button: a place keeps its capitals
  assert.deepEqual(c.all('.kat__obj-actions .nc-keep-case').map((e) => c.text(e)), ['S02E01']);
  assert.deepEqual(c.all('.kat__neighbours .nc-keep-case').map((e) => c.text(e)), ['S01E04', 'S02E02']);
  await c.click(c.button('season 2'));
  await c.until(() => headers(c).length, 'the series’ page');
  assert.equal(path(), '/katalog/item/s1?season=2');
  assert.deepEqual(openOnes(c), ['season 2']);
  await c.close();
  const s = await episode('s1e1');
  await s.click(s.button('Pellam Bay'));
  await s.until(() => headers(s).length);
  assert.equal(path(), '/katalog/item/s1');
  await s.close();
});

test('K.C35: the episodes before and after are buttons named by their places, in the listed order', async () => {
  // the last of season 1: the next one is the first of season 2
  const c = await episode('s1e6');
  const pair = () => c.all('.kat__neighbours button').map((b) => [b.getAttribute('aria-label'), c.text(b)]);
  assert.deepEqual(pair(), [
    ['previous S01E03', 'S01E03'],
    ['next S02E01', 'S02E01'],
  ]);
  (c.button('next S02E01') as HTMLElement).focus();
  await c.click(c.button('next S02E01'));
  await c.until(() => h1(c) === 'Episode 2' && c.button('next S02E02'), 'the next one');
  assert.equal(path(), '/katalog/item/s1e1');
  await c.until(() => document.activeElement === c.button('next S02E02'), 'the focus stays on the button');
  await c.click(c.button('previous S01E04'));
  await c.until(() => h1(c) === 'Episode 7');
  await c.close();
});

test('K.C35: the first episode has no button before it and the last none after; one without numbers has the words', async () => {
  const first = await episode('s1e0');
  assert.deepEqual(first.all('.kat__neighbours button').map((b) => b.getAttribute('aria-label')), ['next S01E02']);
  await first.close();
  const last = await episode('s3sp2');
  assert.equal(last.all('.kat__neighbours button').length, 1);
  assert.ok(last.button(/^previous/));
  await last.close();
  const bare = await episode('s3x');
  assert.ok(bare.all('.kat__way-back button').map((b) => bare.text(b)).includes('no season'));
  await bare.close();
});

test('K.C35: an episode without a series has a title’s page: back to other, no buttons before and after', async () => {
  const c = await openConsole('/katalog/item/o3', server.answer);
  await c.until(() => c.button('other'), 'back to other');
  assert.ok(!c.find('.kat__episode-nav'));
  await c.click(c.button('other'));
  await c.until(() => window.location.pathname === '/katalog/other', 'the view other');
  await c.close();
});

test('K.C35: after delete the series’ page opens with the episode’s season open and says what was deleted', async () => {
  const c = await episode('s1e1', (a) => {
    if (/\bdeleteItem\(/.test(a.query)) return { data: { deleteItem: { itemId: 's1e1', items: 1, seasons: 0, episodes: 1, files: 0, packages: 0, errors: [], kept: [], onlyCopies: [], unlinked: [] } } };
    return server.answer(a);
  });
  await c.click(c.button('delete'));
  await c.until(() => c.dialog() && !c.find('.nc-spinner', c.dialog()!), 'what goes');
  await c.click(c.button(/^delete/, c.find('.nc-modal__footer', c.dialog()!)!));
  await c.until(() => path() === '/katalog/item/s1?season=2' && c.text().includes('deleted “Episode 2”'), 'the series and the notice');
  await c.until(() => headers(c).length);
  assert.deepEqual(openOnes(c), ['season 2']);
  await c.close();
});

test('K.C35: a title that is gone says so, with back', async () => {
  const c = await openConsole('/katalog/item/nothing-here', server.answer);
  await c.until(() => c.text().includes('this title isn’t in the catalog anymore'), 'gone');
  assert.ok(c.button('back'));
  await c.close();
});

test('K.C35: a title loading shows nothing for 0.4 seconds, then that it is loading', async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const c = await openConsole('/katalog/item/s1', async (a) => {
    if (ITEM.test(a.query)) await held;
    return server.answer(a);
  });
  assert.ok(!c.text().includes('Loading the title'));
  await c.until(() => c.text().includes('Loading the title'), 'said after a moment');
  release();
  await c.until(() => headers(c).length);
  await c.close();
});

test('K.C35: a katalog-manager older than the series’ numbers still shows the page, and the episodes say they couldn’t load', async () => {
  const c = await openConsole('/katalog/item/s1', older.answer);
  await c.until(() => c.text().includes('couldn’t load the episodes'), 'the seasons’ part');
  assert.equal(h1(c), 'Pellam Bay');
  assert.ok(c.text().includes('Check for an app update.'));
  await c.close();
});
