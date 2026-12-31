import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// K.C9: match by hand, describe by hand and the banner of a title that is not
// matched, driven against the harness's stand-in (harness/matches.mjs). A test
// that writes has a stand-in of its own, as the stand-in keeps what was done.

const servers: { stop: () => void }[] = [];
after(() => servers.forEach((s) => s.stop()));

// node's own fetch, as it was before a console put its stub in its place: a
// stand-in asks with the one that stands when it is made
const nodeFetch = globalThis.fetch;

async function fresh(state = '') {
  globalThis.fetch = nodeFetch;
  const s = await standIn(state);
  servers.push(s);
  return s;
}

type Answer = (a: Asked) => Answered | Promise<Answered>;

const IDENTIFY = /mutation[^{]*\{\s*identify\(/;
const DESCRIBE = /mutation[^{]*\{\s*describeByHand/;
const WRITE = /mutation[^{]*\{\s*updateItemFields/;
const MUTATION = /^\s*mutation\b/;
const CANDIDATES = /query MatchCandidates/;
const DIALOG = /query MatchByHand/;

const refusal = (code: string, message = 'the server’s words'): Answered => ({ errors: [{ message, extensions: { code } }] });
const instead = (of: Answer, what: RegExp, with_: Answer): Answer => (a) => (what.test(a.query) ? with_(a) : of(a));

async function open(path: string, answer: Answer) {
  const c = await openConsole(path, answer);
  await c.until(() => c.button('match by hand') ?? c.button('identify'), 'the title’s page');
  return c;
}

// the footer's button first: "match" is one of the choices of "wrong" too
const inDialog = (c: Console, name: string | RegExp) => c.button(name, c.dialog()!.querySelector('.nc-modal__footer')!) ?? c.button(name, c.dialog()!);
const cands = (c: Console) => c.all('.kat__cand', c.dialog()!);
const names = (c: Console) => cands(c).map((li) => c.text(li.querySelector('.kat__cand-pick')));
const chosen = (c: Console) => c.all('.kat__cand-pick[aria-pressed="true"]', c.dialog()!).map((b) => c.text(b));
const send = async (c: Console) => c.click(await c.until(() => inDialog(c, 'match')?.matches(':not([disabled])') && inDialog(c, 'match'), 'match can be pressed'));

async function dialog(c: Console) {
  await c.click(c.button('match by hand'));
  await c.until(() => c.dialog() && cands(c).length, 'the matches');
}

/** The dialog's table: row name → the cells' texts. */
const beside = (c: Console) =>
  Object.fromEntries(
    c.all('.kat__beside tbody tr', c.dialog()!).map((tr) => [c.text(tr.querySelector('th')), Array.from(tr.querySelectorAll('td')).map((td) => c.text(td))]),
  );
const columns = (c: Console) => c.all('.kat__beside thead th', c.dialog()!).map((th) => c.text(th));
const banners = (c: Console, within?: Element) => c.all('.nc-strip', within).map((b) => c.text(b));
// the reads of the dialog the stand-in answered: it refuses the first of a
// dialog, which asks for the viewers it doesn't count
const dialogReads = (c: Console) => c.requests(DIALOG).filter((a) => !/viewers/.test(a.query));

// no name of a file or a folder anywhere in the dialog, in its text or in an
// attribute
function namesNoFile(c: Console) {
  const html = c.dialog()!.outerHTML;
  assert.doesNotMatch(html, /original\.mkv|movies\/|versions\/|\/var\/lib/);
}

test('a matched movie: match by hand in the place of identify, the file beside the match, the matches with the first other one chosen', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h1', server.answer);
  assert.equal(c.button('identify'), null);
  await dialog(c);
  assert.equal(c.text(c.find('.nc-modal__title', c.dialog()!)), 'match by hand');
  assert.deepEqual(columns(c), ['file', 'movie']);
  const rows = beside(c);
  assert.deepEqual(Object.keys(rows), ['picture', 'name', 'year', 'length']);
  assert.deepEqual(rows.name, ['differs', 'Harbour Lights']);
  assert.deepEqual(rows.year, ['1998', '2014']);
  assert.deepEqual(rows.length, ['94 min', '141 min']);
  // what speaks against the match is marked, each with its icon
  assert.equal(c.all('.kat__beside .kat__off', c.dialog()!).length, 3);
  assert.equal(c.all('.kat__beside [role="img"][aria-label="differs"]', c.dialog()!).length, 2);
  assert.deepEqual(names(c), ['The Night Line (1998)', 'Night Line to Ostrow (1997)', 'Harbour Lights (2014)']);
  assert.deepEqual(chosen(c), ['The Night Line (1998)']);
  const [first, second, third] = cands(c);
  assert.match(c.text(first), /id 990211.*96 min/);
  assert.equal(c.text(first.querySelector('.kat__fits')), '96 min');
  assert.equal(second.querySelector('.kat__fits'), null);
  assert.match(c.text(third), /matched/);
  assert.doesNotMatch(c.text(first), /matched|in library/);
  const link = second.querySelector('a')!;
  assert.equal(c.text(link), 'in library');
  assert.equal(link.getAttribute('href'), '/katalog/item/m001');
  assert.equal(link.getAttribute('target'), '_blank');
  // the search is left empty: the catalog searches by what it keeps
  assert.deepEqual(c.requests(CANDIDATES).map((a) => a.variables), [{ id: 'h1', title: null, year: null }]);
  // no viewers while the catalog counts none, and no 0 for them
  assert.doesNotMatch(c.text(c.dialog()), /viewers/);
  namesNoFile(c);
  await c.close();
});

test('match: the chosen one is sent with what the dialog saw; the toast, the dialog closed and the page read again', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h1', server.answer);
  await dialog(c);
  await c.click(inDialog(c, 'Night Line to Ostrow (1997)'));
  assert.deepEqual(chosen(c), ['Night Line to Ostrow (1997)']);
  await send(c);
  await c.until(() => !c.dialog() && /matched Night Line to Ostrow \(1997\)/.test(c.text()), 'the toast, the dialog gone');
  assert.deepEqual(c.requests(IDENTIFY).map((a) => a.variables), [{ id: 'h1', tmdbId: 990386, seen: 'seen-h1-1-MATCHED-open' }]);
  await c.until(() => c.text(c.find('h1')).includes('Night Line to Ostrow'), 'the page read again');
  // the dialog opened again reads anew: the new match is the matched one
  await dialog(c);
  assert.equal(beside(c).name[1], 'Night Line to Ostrow');
  assert.equal(beside(c).name[0], '—');
  await c.close();
});

test('the search: by title, by number, by year, nothing found; Enter sends it; a year that is no year is not sent', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h1', server.answer);
  await dialog(c);
  const searched = () => c.requests(CANDIDATES).map((a) => a.variables);
  await c.type(c.field('title or id', c.dialog()!), 'orchard');
  await c.click(inDialog(c, 'search'));
  await c.until(() => names(c).join() === 'The Orchard Path (2003)', 'by title');
  assert.deepEqual(searched().at(-1), { id: 'h1', title: 'orchard', year: null });
  // its original title stands where it is another one
  assert.match(c.text(cands(c)[0]), /Der Obstweg/);
  await c.type(c.field('title or id', c.dialog()!), '990619');
  c.field('title or id', c.dialog()!).focus();
  await c.press('Enter');
  await c.until(() => names(c).join() === 'Signal Hill (2011)', 'by number, sent by Enter');
  await c.type(c.field('year', c.dialog()!), 'soon');
  const before = searched().length;
  await c.click(inDialog(c, 'search'));
  assert.match(c.text(c.dialog()), /not a whole number/);
  assert.equal(searched().length, before);
  await c.type(c.field('title or id', c.dialog()!), 'no such film');
  await c.type(c.field('year', c.dialog()!), '1998');
  await c.click(inDialog(c, 'search'));
  await c.until(() => /matches\s*0/.test(c.text(c.dialog())), 'none');
  assert.deepEqual(searched().at(-1), { id: 'h1', title: 'no such film', year: 1998 });
  assert.equal(cands(c).length, 0);
  assert.equal(inDialog(c, 'match')!.hasAttribute('disabled'), true);
  await c.close();
});

test('a search’s place is held while it runs, the fields stay usable, and an answer after another search is dropped', async () => {
  const server = await fresh();
  let slow: ((v: void) => void) | null = null;
  let failing = false;
  const c = await open('/katalog/item/h1', async (a) => {
    if (CANDIDATES.test(a.query) && a.variables.title === 'slow') {
      const fails = failing;
      await new Promise<void>((r) => (slow = r));
      if (fails) return { status: 502 };
    }
    return server.answer(a);
  });
  await dialog(c);
  await c.type(c.field('title or id', c.dialog()!), 'slow');
  await c.click(inDialog(c, 'search'));
  await c.until(() => c.find('.kat__cands-held', c.dialog()!), 'the place held');
  assert.equal(c.field('title or id', c.dialog()!).disabled, false);
  assert.equal(inDialog(c, 'match')!.hasAttribute('disabled'), true);
  await c.type(c.field('title or id', c.dialog()!), 'orchard');
  await c.click(inDialog(c, 'search'));
  await c.until(() => names(c).join() === 'The Orchard Path (2003)', 'the newer search');
  slow!();
  await new Promise((r) => setTimeout(r, 300));
  await c.until(() => true);
  assert.deepEqual(names(c), ['The Orchard Path (2003)']);
  assert.deepEqual(chosen(c), ['The Orchard Path (2003)']);
  // a failure that comes after another search says nothing either
  slow = null;
  await c.type(c.field('title or id', c.dialog()!), 'slow');
  failing = true;
  await c.click(inDialog(c, 'search'));
  await c.until(() => slow, 'the slow search');
  await c.type(c.field('title or id', c.dialog()!), 'orchard');
  await c.click(inDialog(c, 'search'));
  await c.until(() => names(c).join() === 'The Orchard Path (2003)', 'the newer search');
  slow!();
  await new Promise((r) => setTimeout(r, 300));
  await c.until(() => true);
  assert.deepEqual(names(c), ['The Orchard Path (2003)']);
  assert.doesNotMatch(c.text(c.dialog()), /matches not loaded/);
  await c.close();
});

test('no key: key not set with open settings; no answer: matches not loaded with try again; the file and the match stand', async () => {
  const server = await fresh();
  let answer: Answered = refusal('NO_KEY');
  let failing = true;
  const c = await open('/katalog/item/h1', instead(server.answer, CANDIDATES, (a) => (failing ? answer : server.answer(a))));
  await c.click(c.button('match by hand'));
  await c.until(() => /key not set/.test(c.text(c.dialog())), 'no key');
  assert.equal(c.find('a[href="/katalog-manage/settings"]', c.dialog()!)?.textContent, 'open settings');
  assert.equal(beside(c).name[1], 'Harbour Lights');
  assert.equal(inDialog(c, 'match')!.hasAttribute('disabled'), true);
  answer = refusal('ENRICHMENT_UNAVAILABLE');
  await c.click(inDialog(c, 'search'));
  await c.until(() => /matches not loaded/.test(c.text(c.dialog())), 'no answer');
  failing = false;
  await c.click(inDialog(c, 'try again'));
  await c.until(() => cands(c).length === 3, 'loaded');
  failing = true;
  answer = { status: 502 };
  await c.click(inDialog(c, 'search'));
  await c.until(() => /matches not loaded/.test(c.text(c.dialog())), 'a server that fails');
  assert.equal(cands(c).length, 0);
  await c.close();
});

test('changed meanwhile: match changed with reload, nothing sent again until it is pressed; reload reads it all anew', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h1', server.answer);
  await dialog(c);
  // somebody matches the title meanwhile
  await server.answer({
    query: 'mutation($id: ID!, $tmdbId: Int, $seen: String) { identify(id: $id, tmdbId: $tmdbId, seen: $seen) { status } }',
    variables: { id: 'h1', tmdbId: 990386, seen: 'seen-h1-1-MATCHED-open' },
  });
  await send(c);
  await c.until(() => /match changed/.test(c.text(c.dialog())), 'the banner');
  assert.equal(inDialog(c, 'match')!.hasAttribute('disabled'), true);
  assert.equal(dialogReads(c).length, 1);
  assert.equal(beside(c).name[1], 'Harbour Lights');
  // the focus is on the banner, in the dialog
  assert.match(c.text(document.activeElement), /match changed/);
  await c.click(inDialog(c, 'reload'));
  await c.until(() => beside(c).name?.[1] === 'Night Line to Ostrow' && cands(c).length === 3, 'read anew');
  assert.doesNotMatch(c.text(c.dialog()), /match changed/);
  assert.equal(c.requests(CANDIDATES).length, 2);
  await send(c);
  await c.until(() => !c.dialog(), 'matched');
  assert.deepEqual(
    c.requests(IDENTIFY).map((a) => a.variables.seen),
    ['seen-h1-1-MATCHED-open', 'seen-h1-2-MATCHED-open'],
  );
  await c.close();
});

test('what was seen is read with what is shown, and never again behind the dialog', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/p1', server.answer);
  await dialog(c);
  await c.note({ type: 'item.updated', itemId: 'p1' });
  await new Promise((r) => setTimeout(r, 1500));
  await c.renew('another');
  assert.equal(dialogReads(c).length, 1);
  await send(c);
  await c.until(() => !c.dialog(), 'matched');
  assert.equal(c.requests(IDENTIFY)[0].variables.seen, 'seen-p1-1-MATCHED-open');
  await c.close();
});

test('a match that ends as failed may be written: the title is read again and shown as it is', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h1', async (a) => {
    if (!IDENTIFY.test(a.query)) return server.answer(a);
    await server.answer(a);
    return { data: { identify: { status: 'failed', message: 'The pictures could not be written.' } } };
  });
  await dialog(c);
  const posters = () => c.fetched.filter((u) => /h1\/poster/.test(u)).length;
  const before = posters();
  await send(c);
  await c.until(() => beside(c).name?.[1] === 'The Night Line', 'shown as it is now');
  assert.deepEqual(banners(c, c.dialog()!).map((t) => /matched/.test(t) && !/not matched/.test(t)), [true]);
  assert.match(c.text(c.dialog()), /could not be written/);
  await c.until(() => c.text(c.find('h1')).includes('The Night Line'), 'the page too');
  // the pictures keep their address: the page's and the dialog's are both loaded anew
  await c.until(() => posters() === before + 2, 'the new posters');
  // nothing chosen for the old match stands, and what comes next is sent with
  // what was read again
  assert.deepEqual(chosen(c), []);
  assert.equal(inDialog(c, 'match')!.hasAttribute('disabled'), true);
  await c.click(inDialog(c, 'Night Line to Ostrow (1997)'));
  await send(c);
  await c.until(() => c.requests(IDENTIFY).length === 2, 'sent again');
  assert.deepEqual(c.requests(IDENTIFY).map((a) => a.variables.seen), ['seen-h1-1-MATCHED-open', 'seen-h1-2-MATCHED-open']);
  await c.close();
});

test('the file’s frame is no poster of the match, and a year set by hand is not the match’s', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h1', async (a) => {
    const d = await server.answer(a);
    if (DIALOG.test(a.query) && d.data) {
      const { item } = d.data as { item: { artwork: unknown; year: number } };
      item.artwork = [{ kind: 'poster', url: 'extracted:keyframe' }];
      item.year = 1990;
    }
    return d;
  });
  await dialog(c);
  const rows = beside(c);
  assert.deepEqual(rows.picture, ['', '—']);
  assert.equal(c.all('.kat__beside .kat__post', c.dialog()!).length, 0);
  assert.equal(c.all('.kat__beside .kat__still', c.dialog()!).length, 1);
  // the year sign's two years, whatever the title's year says
  assert.deepEqual(rows.year, ['1998', '2014']);
  await c.close();
});

test('a catalog that counts no viewers is asked for them once', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h1', server.answer);
  await dialog(c);
  await c.click(inDialog(c, 'cancel'));
  await c.until(() => !c.dialog(), 'left');
  await dialog(c);
  assert.deepEqual(c.requests(DIALOG).map((a) => /viewers/.test(a.query)), [true, false, false]);
  await c.close();
});

test('a match not done, and each refusal: the banner in the dialog, the choice kept', async () => {
  const server = await fresh();
  let answer: Answered = { data: { identify: { status: 'not_found', message: 'No title matches that search.' } } };
  const c = await open('/katalog/item/h1', instead(server.answer, IDENTIFY, () => answer));
  await dialog(c);
  await c.click(inDialog(c, 'Night Line to Ostrow (1997)'));
  const said = async (what: RegExp) => {
    await send(c);
    await c.until(() => banners(c, c.dialog()!).some((t) => what.test(t)), String(what));
    assert.deepEqual(chosen(c), ['Night Line to Ostrow (1997)']);
    assert.equal(beside(c).name[1], 'Harbour Lights');
  };
  await said(/not matched/);
  assert.match(c.text(c.dialog()), /No title matches that search/);
  answer = refusal('CATALOG_BUSY', 'The catalog is busy. Nothing was changed. Try again.');
  await said(/catalog busy/);
  answer = refusal('NOT_FOUND', 'there is no item h1');
  await said(/not matched/);
  answer = refusal('NO_KEY');
  await said(/key not set/);
  assert.ok(c.find('.nc-strip a[href="/katalog-manage/settings"]', c.dialog()!));
  answer = refusal('ENRICHMENT_UNAVAILABLE');
  await said(/not matched/);
  const sent = c.requests(IDENTIFY).length;
  await c.click(inDialog(c, 'try again'));
  await c.until(() => c.requests(IDENTIFY).length === sent + 1, 'sent again');
  // a refusal changes nothing: the title was read again only after the answer that was not done
  assert.equal(dialogReads(c).length, 2);
  await c.close();
});

test('a dialog left while its match is under way shows it again; the failure of a left one shows on the page', async () => {
  const server = await fresh();
  let fail!: () => void;
  const held = new Promise<Answered>((resolve) => {
    fail = () => resolve(refusal('MATCH_CHANGED'));
  });
  const c = await open('/katalog/item/h1', instead(server.answer, IDENTIFY, () => held));
  await dialog(c);
  await send(c);
  await c.click(inDialog(c, 'cancel'));
  await c.until(() => !c.dialog(), 'left');
  await dialog(c);
  assert.equal(inDialog(c, 'match')!.hasAttribute('disabled') || inDialog(c, 'match')!.getAttribute('aria-busy') === 'true', true);
  await c.click(inDialog(c, 'match'));
  assert.equal(c.requests(IDENTIFY).length, 1);
  await c.click(inDialog(c, 'cancel'));
  fail();
  await c.until(() => banners(c).some((t) => /not matched/.test(t)), 'on the page');
  await c.close();
});

test('a title without a match: the banner with both ways, the file alone, a match sent without seen', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h3', server.answer);
  const banner = await c.until(() => c.find('.kat__match-banner'), 'the banner');
  assert.match(c.text(banner), /match not matched/);
  assert.ok(c.button('describe by hand', banner));
  await c.click(c.button('match by hand', banner));
  await c.until(() => c.dialog() && cands(c).length, 'the matches');
  assert.deepEqual(columns(c), ['file']);
  assert.deepEqual(beside(c), { picture: [''], length: ['88 min'] });
  namesNoFile(c);
  await send(c);
  await c.until(() => !c.dialog(), 'matched');
  assert.deepEqual(Object.keys(c.requests(IDENTIFY)[0].variables).sort(), ['id', 'seen', 'tmdbId']);
  assert.equal(c.requests(IDENTIFY)[0].variables.seen, null);
  await c.until(() => !c.find('.kat__match-banner'), 'the banner gone');
  // the button that opened the dialog went with the banner
  await c.until(() => document.activeElement === c.button('match by hand'), 'the focus on the head’s button');
  await c.close();
});

test('a title described by hand says so, with match by hand alone', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h4', server.answer);
  const banner = await c.until(() => c.find('.kat__match-banner'), 'the banner');
  assert.match(c.text(banner), /match by hand/);
  assert.equal(c.button('describe by hand', banner), null);
  await c.close();
});

test('a matched title has no banner; a series’ match stands beside its episodes, without a length', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/p1', server.answer);
  assert.equal(c.find('.kat__match-banner'), null);
  await dialog(c);
  assert.deepEqual(columns(c), ['file', 'series']);
  const rows = beside(c);
  assert.deepEqual(Object.keys(rows), ['picture', 'name', 'year', 'episodes']);
  assert.deepEqual(rows.name, ['differs', 'Pellam Bay']);
  assert.deepEqual(rows.episodes, ['24', '']);
  assert.deepEqual(names(c), ['Pellam Bay (2019)', 'Pelham Bay Stories (2016)']);
  // the first that the series has not
  assert.deepEqual(chosen(c), ['Pellam Bay (2019)']);
  await c.close();
});

test('an episode is matched through its series', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/p1e4', server.answer);
  assert.equal(c.button('identify'), null);
  assert.equal(c.find('.kat__match-banner'), null);
  await c.until(() => c.button('match by hand'), 'the button');
  await c.click(c.button('match by hand'));
  await c.until(() => c.dialog() && c.find('.kat__match-episode', c.dialog()!), 'the episode’s dialog');
  await c.click(c.button('series', c.dialog()!));
  await c.until(() => c.dialog() && cands(c).length, 'the series’ matches');
  assert.equal(c.requests(DIALOG).at(-1)!.variables.id, 'p1');
  assert.deepEqual(columns(c), ['file', 'series']);
  await c.close();
});

test('the viewers stand in the dialog once the catalog counts them and one reported', async () => {
  const server = await fresh('viewers');
  const reported = await open('/katalog/item/h1', async (a) => {
    const d = await server.answer(a);
    if (DIALOG.test(a.query)) (d.data as { item: { matchCheck: { viewers: number } } }).item.matchCheck.viewers = 3;
    return d;
  });
  await dialog(reported);
  assert.deepEqual(beside(reported).viewers, ['3', '']);
  await reported.close();
  const none = await open('/katalog/item/h1', server.answer);
  await dialog(none);
  assert.equal(beside(none).viewers, undefined);
  await none.close();
});

test('a katalog-manager without matching by hand: identify as before, no banner, no error', async () => {
  const server = await fresh('nomatching');
  const c = await openConsole('/katalog/item/h3', server.answer);
  await c.until(() => c.button('identify'), 'identify');
  assert.equal(c.button('match by hand'), null);
  assert.equal(c.find('.kat__match-banner'), null);
  assert.deepEqual(banners(c), []);
  await c.click(c.button('identify'));
  assert.match(c.text(c.dialog()), /tmdb id/);
  await c.close();
});

test('the address opens the dialog it names, once', async () => {
  const server = await fresh();
  const c = await openConsole('/katalog/item/h3?tab=details&open=match', server.answer);
  await c.until(() => c.dialog() && cands(c).length, 'match by hand');
  await c.click(inDialog(c, 'cancel'));
  await c.until(() => !c.dialog(), 'closed, and it stays closed');
  await c.close();
  const d = await openConsole('/katalog/item/h3?tab=details&open=describe', server.answer);
  await d.until(() => d.dialog() && d.text(d.find('.nc-modal__title', d.dialog()!)) === 'describe by hand', 'describe by hand');
  await d.close();
  // a katalog-manager without it opens nothing
  const old = await openConsole('/katalog/item/h3?open=match', (await fresh('nomatching')).answer);
  await old.until(() => old.button('identify'), 'the page');
  assert.equal(old.dialog(), null);
  await old.close();
});

const describe_ = async (c: Console) => {
  const banner = await c.until(() => c.find('.kat__match-banner'), 'the banner');
  await c.click(c.button('describe by hand', banner));
  await c.until(() => c.dialog()?.querySelector('[data-field="title"] input'), 'the fields');
};

test('describe by hand: the focus in the title, the title marked, then every field that holds a value written', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h3', server.answer);
  await describe_(c);
  assert.equal(c.text(c.find('.nc-modal__title', c.dialog()!)), 'describe by hand');
  assert.match(c.text(c.dialog()), /kept by hand/);
  assert.match(c.text(c.dialog()), /after saving/);
  await c.until(() => document.activeElement === c.field('title', c.dialog()!), 'the focus in the title');
  assert.equal(inDialog(c, 'unlock'), null);
  assert.equal(c.button(/^use the catalog’s value/, c.dialog()!), null);
  await c.click(inDialog(c, 'save'));
  await c.until(() => !c.dialog() && /saved/.test(c.text()), 'saved');
  const writes = c.requests(MUTATION);
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0].variables, { id: 'h3', on: true, seen: null });
  assert.match(writes[1].query, WRITE);
  assert.deepEqual(writes[1].variables.set, { title: 'Signal Hill', sortTitle: 'signal hill', description: 'A made-up title of the harness.', genres: ['drama'] });
  await c.until(() => /match by hand/.test(c.text(c.find('.kat__match-banner'))), 'the banner says by hand');
  await c.close();
});

test('describe by hand left without saving changes nothing', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h3', server.answer);
  await describe_(c);
  await c.type(c.field('title', c.dialog()!), 'Another Hill');
  await c.click(inDialog(c, 'cancel'));
  await c.until(() => !c.dialog(), 'left');
  assert.equal(c.requests(MUTATION).length, 0);
  await c.close();
});

test('a title matched while it was described: match changed, nothing written over it; reload reads it anew', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h3', server.answer);
  await describe_(c);
  // somebody matches the title meanwhile
  await server.answer({ query: 'mutation($id: ID!, $tmdbId: Int) { identify(id: $id, tmdbId: $tmdbId) { status } }', variables: { id: 'h3', tmdbId: 990619 } });
  await c.click(inDialog(c, 'save'));
  await c.until(() => /match changed/.test(c.text(c.dialog())), 'the banner');
  assert.equal(c.requests(MUTATION).length, 0);
  await c.click(inDialog(c, 'reload'));
  await c.until(() => c.dialog()?.querySelector('[data-field="title"] input') && !/match changed/.test(c.text(c.dialog())), 'read anew');
  await c.click(inDialog(c, 'save'));
  await c.until(() => !c.dialog(), 'saved');
  assert.equal(c.requests(DESCRIBE)[0].variables.seen, 'seen-h3-2-MATCHED-open');
  await c.close();
});

test('the mark refused as changed: match changed, no field written, the dialog stays', async () => {
  const server = await fresh();
  const c = await open('/katalog/item/h3', instead(server.answer, DESCRIBE, () => refusal('MATCH_CHANGED')));
  await describe_(c);
  await c.type(c.field('title', c.dialog()!), 'Another Hill');
  await c.click(inDialog(c, 'save'));
  await c.until(() => /match changed/.test(c.text(c.dialog())), 'the banner');
  assert.equal(c.requests(WRITE).length, 0);
  assert.equal(c.field('title', c.dialog()!).value, 'Another Hill');
  await c.close();
});

test('fields that are not saved after the mark: the dialog says so, keeps them as typed, and saves them at the next try', async () => {
  const server = await fresh();
  let failing = true;
  // a matched title, so that the mark is held against what was seen
  const c = await openConsole(
    '/katalog/item/h1?open=describe',
    instead(server.answer, WRITE, (a) => (failing ? refusal('CATALOG_FAILED', 'The catalog could not do it.') : server.answer(a))),
  );
  await c.until(() => c.dialog()?.querySelector('[data-field="title"] input'), 'the fields');
  await c.type(c.field('title', c.dialog()!), 'Another Hill');
  await c.click(inDialog(c, 'save'));
  await c.until(() => banners(c, c.dialog()!).length, 'the banner');
  assert.equal(c.field('title', c.dialog()!).value, 'Another Hill');
  assert.equal(c.requests(DESCRIBE).length, 1);
  failing = false;
  await c.click(inDialog(c, 'save'));
  await c.until(() => !c.dialog() && /saved/.test(c.text()), 'saved, and closed');
  const [first, second] = c.requests(DESCRIBE).map((a) => a.variables.seen);
  assert.equal(first, 'seen-h1-1-MATCHED-open');
  assert.notEqual(second, first);
  assert.equal(c.requests(WRITE).length, 2);
  await c.close();
});
