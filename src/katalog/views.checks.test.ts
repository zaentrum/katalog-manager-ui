import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// K.C51: matches to check, the third part of needs attention, and the choice
// wrong of match by hand, driven against the harness's stand-in
// (harness/matches.mjs, harness/checks.mjs). Each test has a stand-in of its
// own, as the stand-in keeps what was done.

const servers: { stop: () => void }[] = [];
after(() => servers.forEach((s) => s.stop()));

const nodeFetch = globalThis.fetch;

async function fresh(state = '') {
  globalThis.fetch = nodeFetch;
  const s = await standIn(state);
  servers.push(s);
  return s;
}

type Answer = (a: Asked) => Answered | Promise<Answered>;

const ATTENTION = '/katalog-manage/attention';
const IDENTIFY = /mutation[^{]*\{\s*identify\(/;
const ANSWER = /mutation[^{]*\{\s*answerMatch/;
const REMOVE = /mutation[^{]*\{\s*deleteItem/;
const DIALOG = /query MatchByHand/;
const CANDIDATES = /query MatchCandidates/;

const refusal = (code: string, message = 'the server’s words'): Answered => ({ errors: [{ message, extensions: { code } }] });
const instead = (of: Answer, what: RegExp, with_: Answer): Answer => (a) => (what.test(a.query) ? with_(a) : of(a));

const part = (c: Console) => c.all('.kat__attention-part').find((p) => c.text(p.querySelector('h3')).startsWith('matches to check')) ?? null;
const rows = (c: Console) => c.all('.kat__check');
const names = (c: Console) => rows(c).map((r) => c.text(r.querySelector('.kat__check-name')));
const lines = (c: Console, row: Element) =>
  c.all('.nc-facts__item', row).map((i) => `${c.text(i.querySelector('.nc-facts__name'))} ${c.text(i.querySelector('.nc-facts__value'))}`);
// the footer's button first: "match" is one of the choices of "wrong" too
const inDialog = (c: Console, name: string | RegExp) => c.button(name, c.dialog()!.querySelector('.nc-modal__footer')!) ?? c.button(name, c.dialog()!);
const cands = (c: Console) => c.all('.kat__cand', c.dialog()!);
const switches = (c: Console) => c.all('.kat__wrong-choice', c.dialog()!).map((b) => c.text(b));
const pressed = (c: Console) => c.all('.kat__wrong-choice[aria-pressed="true"]', c.dialog()!).map((b) => c.text(b));
const footer = (c: Console) => c.all('.nc-modal__footer button', c.dialog()!).map((b) => c.text(b));
const facts = (c: Console) =>
  c.all('.nc-facts__item', c.dialog()!).map((i) => `${c.text(i.querySelector('.nc-facts__name'))} ${c.text(i.querySelector('.nc-facts__value'))}`);
const banners = (c: Console, within?: Element) => c.all('.nc-strip', within).map((b) => c.text(b));
const writes = (c: Console) => c.requests(/^\s*mutation\b/);

async function attention(state = '', answer?: (s: Answer) => Answer) {
  const server = await fresh(state);
  const c = await openConsole(ATTENTION, answer ? answer(server.answer) : server.answer);
  return { server, c };
}

/** The dialog of the row whose name starts so, with what it shows read. */
async function fromRow(c: Console, name: string) {
  const row = await c.until(() => rows(c).find((r) => c.text(r.querySelector('.kat__check-name')).startsWith(name)), `the row of ${name}`);
  await c.click(c.button('match by hand', row));
  await c.until(() => c.dialog() && c.find('.kat__beside, .kat__match-episode', c.dialog()!), 'the dialog');
}

const press = async (c: Console, name: string) =>
  c.click(await c.until(() => inDialog(c, name)?.matches(':not([disabled])') && inDialog(c, name), `${name} can be pressed`));

test('needs attention lists the matches to check: the count, a row a title with what speaks against it, and match by hand', async () => {
  const { c } = await attention();
  await c.until(() => rows(c).length === 3, 'the rows');
  assert.equal(c.text(part(c)!.querySelector('h3')), 'matches to check 3');
  assert.deepEqual(names(c), ['Harbour Lights (2014)', 'The Glass Coast (2009)', 'Pellam Bay (2019)']);
  assert.deepEqual(rows(c).map((r) => lines(c, r)), [
    ['length 94 min · movie 141 min', 'year 1998 · movie 2014', 'name differs'],
    ['length 61 min · movie 128 min'],
    ['name differs'],
  ]);
  assert.equal(rows(c)[0].querySelector('a')!.getAttribute('href'), '/katalog/item/h1');
  assert.equal(c.button('show 10 more'), null);
  // the number in the side navigation takes them in
  const failed = Number(c.text(c.all('.kat__attention-part h3 .kat__count')[0]));
  const breaking = Number(c.text(c.all('.kat__attention-part h3 .kat__count')[1]));
  await c.until(() => c.find(`[aria-label="needs attention, ${failed + breaking + 3}"]`), 'the count in the navigation');
  assert.doesNotMatch(c.text(part(c)!), /original\.mkv|movies\/|versions\//);
  await c.close();
});

test('none, one, eleven and three hundred: the part is left out, or ten and show 10 more until all stand', async () => {
  const none = await attention('nochecks');
  await none.c.until(() => none.c.text().includes('titles that break a rule'), 'the view');
  assert.equal(part(none.c), null);
  await none.c.close();

  const one = await attention('onecheck');
  await one.c.until(() => rows(one.c).length === 1, 'one');
  assert.equal(one.c.button('show 10 more'), null);
  await one.c.close();

  const eleven = await attention('elevenchecks');
  await eleven.c.until(() => rows(eleven.c).length === 10, 'ten');
  assert.equal(eleven.c.text(part(eleven.c)!.querySelector('h3')), 'matches to check 11');
  await eleven.c.click(eleven.c.button('show 10 more'));
  await eleven.c.until(() => rows(eleven.c).length === 11, 'all');
  assert.equal(eleven.c.button('show 10 more'), null);
  // the button went with the last rows: the focus on the first that came
  await eleven.c.until(() => document.activeElement === eleven.c.button('match by hand', rows(eleven.c)[10]), 'the focus on the new row');
  await eleven.c.close();

  const many = await attention('manychecks');
  await many.c.until(() => rows(many.c).length === 10, 'ten of many');
  assert.equal(many.c.text(part(many.c)!.querySelector('h3')), 'matches to check 300');
  await many.c.click(many.c.button('show 10 more'));
  await many.c.until(() => rows(many.c).length === 20, 'twenty');
  assert.equal(new Set(names(many.c)).size, 20);
  await many.c.close();
});

test('a catalog without the matches to check: needs attention as before, no error, the count without them', async () => {
  const { c } = await attention('nomatching');
  await c.until(() => c.text().includes('titles that break a rule'), 'the view');
  await c.until(() => c.find('[aria-label^="needs attention, "]'), 'the count');
  assert.equal(part(c), null);
  assert.doesNotMatch(c.text(), /matches to check|couldn’t load/);
  assert.deepEqual(banners(c), []);
  await c.close();
});

test('the list couldn’t load: the other parts stand, try again reads it', async () => {
  let failing = true;
  const { c } = await attention('', (s) => (a) => (failing && /matchChecks/.test(a.query) ? { errors: [{ message: 'The database gives no answer.' }] } : s(a)));
  await c.until(() => c.text().includes('couldn’t load the matches to check'), 'the failure');
  assert.match(c.text(), /failed steps/);
  assert.match(c.text(), /titles that break a rule/);
  // the count keeps the two parts it could read
  await c.until(() => c.find('[aria-label^="needs attention, "]'), 'the count');
  failing = false;
  await c.click(c.button('try again', part(c)!));
  await c.until(() => rows(c).length === 3, 'loaded');
  await c.close();
});

test('matched from a row: the list is read again, the row gone, the focus on the next one', async () => {
  const { c } = await attention();
  await fromRow(c, 'The Glass Coast');
  assert.equal(c.requests(DIALOG)[0].variables.id, 'h2');
  await press(c, 'match');
  await c.until(() => !c.dialog() && rows(c).length === 2, 'gone');
  assert.match(c.text(), /matched /);
  await c.until(() => document.activeElement === c.button('match by hand', rows(c)[1]), 'the focus on the row after');
  await c.close();
});

test('wrong on a movie: four choices, match chosen; file and part say what is missing again; each has its button', async () => {
  const { c } = await attention();
  await fromRow(c, 'Harbour Lights');
  await c.until(() => cands(c).length === 3, 'the matches');
  assert.deepEqual(switches(c), ['match', 'file', 'part', 'nothing']);
  assert.deepEqual(pressed(c), ['match']);
  assert.deepEqual(footer(c), ['cancel', 'match']);
  await press(c, 'file');
  assert.ok(facts(c).includes('missing again Harbour Lights (2014)'), facts(c).join());
  assert.deepEqual(footer(c), ['remove file', 'cancel', 'match']);
  // the one it has is no match for another film
  assert.equal(cands(c).length, 2);
  await press(c, 'part');
  assert.ok(facts(c).includes('missing again Harbour Lights (2014)'));
  assert.deepEqual(footer(c), ['cancel', 'save']);
  assert.equal(cands(c).length, 0);
  await press(c, 'nothing');
  assert.ok(!facts(c).some((f) => f.startsWith('missing again')));
  assert.deepEqual(footer(c), ['cancel', 'save']);
  await c.close();
});

test('part and nothing are answered with what was seen, and the toast says which; the list is read again', async () => {
  for (const [choice, answer, toast] of [['part', 'PART', 'file a part'], ['nothing', 'RIGHT', 'match right']] as const) {
    const { c } = await attention();
    await fromRow(c, 'The Glass Coast');
    await press(c, choice);
    await press(c, 'save');
    await c.until(() => c.text().includes(toast), toast);
    assert.deepEqual(writes(c).map((a) => a.variables), [{ id: 'h2', seen: 'seen-h2-1-MATCHED-open', answer }]);
    assert.match(writes(c)[0].query, ANSWER);
    await c.until(() => rows(c).length === 2, 'the row gone');
    // the row the dialog was opened from is gone: the focus on the one after it
    await press(c, 'cancel');
    await c.until(() => document.activeElement === c.button('match by hand', rows(c)[1]), 'the focus on a row');
    await c.close();
  }
});

test('the open dialog goes on with what the answer saw: a second answer is sent with the next seen', async () => {
  const { c } = await attention();
  await fromRow(c, 'The Glass Coast');
  await press(c, 'part');
  await press(c, 'save');
  await c.until(() => facts(c).some((f) => f.startsWith('answered ')), 'answered');
  await press(c, 'nothing');
  await press(c, 'save');
  await c.until(() => c.text().includes('match right'), 'answered again');
  assert.deepEqual(writes(c).map((a) => a.variables.seen), ['seen-h2-1-MATCHED-open', 'seen-h2-1-MATCHED-PART']);
  assert.deepEqual(banners(c, c.dialog()!), []);
  // and it read the title once
  assert.equal(c.requests(DIALOG).filter((a) => !/viewers/.test(a.query)).length, 1);
  await c.close();
});

test('the dialog opened again has the last answer chosen, with its day', async () => {
  const { server, c } = await attention();
  await fromRow(c, 'The Glass Coast');
  await press(c, 'part');
  await press(c, 'save');
  await c.until(() => c.text().includes('file a part'), 'saved');
  await c.close();
  globalThis.fetch = nodeFetch;
  const d = await openConsole('/katalog/item/h2', server.answer);
  await d.until(() => d.button('match by hand'), 'the page');
  await d.click(d.button('match by hand'));
  await d.until(() => d.dialog() && d.find('.kat__beside', d.dialog()!), 'the dialog');
  assert.deepEqual(pressed(d), ['part']);
  assert.ok(facts(d).includes('answered 30 Dec 2026'), facts(d).join());
  await d.close();
});

test('an answer refused as changed: match changed with reload, nothing kept; another refusal keeps the choice', async () => {
  let answer: Answered = refusal('MATCH_CHANGED');
  const { c } = await attention('', (s) => instead(s, ANSWER, () => answer));
  await fromRow(c, 'The Glass Coast');
  await press(c, 'part');
  await press(c, 'save');
  await c.until(() => banners(c, c.dialog()!).some((t) => /match changed/.test(t)), 'changed');
  assert.equal(inDialog(c, 'save')!.hasAttribute('disabled'), true);
  await press(c, 'reload');
  await c.until(() => c.dialog() && c.find('.kat__beside', c.dialog()!) && !banners(c, c.dialog()!).length, 'read anew');
  assert.equal(c.requests(DIALOG).filter((a) => !/viewers/.test(a.query)).length, 2);
  answer = refusal('CATALOG_BUSY', 'The catalog is busy. Nothing was changed. Try again.');
  await press(c, 'part');
  await press(c, 'save');
  await c.until(() => banners(c, c.dialog()!).some((t) => /catalog busy/.test(t)), 'busy');
  assert.deepEqual(pressed(c), ['part']);
  await c.close();
});

test('a series has match and nothing', async () => {
  const { c } = await attention();
  await fromRow(c, 'Pellam Bay');
  assert.deepEqual(switches(c), ['match', 'nothing']);
  await press(c, 'nothing');
  await press(c, 'save');
  await c.until(() => c.text().includes('match right'), 'answered');
  assert.deepEqual(writes(c).map((a) => a.variables), [{ id: 'p1', seen: 'seen-p1-1-MATCHED-open', answer: 'RIGHT' }]);
  await c.close();
});

test('an episode: its file and number, series, file, part and nothing with none chosen; series opens the series’ dialog', async () => {
  const { c } = await attention('viewers');
  await c.until(() => rows(c).length === 4, 'the rows');
  assert.deepEqual(names(c)[0], 'Pellam Bay · S01E04');
  assert.deepEqual(lines(c, rows(c)[0]), ['viewers 3']);
  await fromRow(c, 'Pellam Bay · S01E04');
  assert.match(c.text(c.find('.kat__match-episode', c.dialog()!)), /S01E04.*The Tide/);
  assert.ok(facts(c).includes('viewers 3'), facts(c).join());
  assert.deepEqual(switches(c), ['series', 'file', 'part', 'nothing']);
  assert.deepEqual(pressed(c), []);
  assert.equal(inDialog(c, 'save')!.hasAttribute('disabled'), true);
  // an episode has no matches of its own: none are asked
  assert.equal(c.requests(CANDIDATES).length, 0);
  await press(c, 'file');
  assert.ok(facts(c).includes('missing again Pellam Bay S01E04'), facts(c).join());
  assert.deepEqual(footer(c), ['remove file', 'cancel']);
  await press(c, 'series');
  await c.until(() => c.dialog() && c.find('.kat__beside', c.dialog()!) && switches(c).join() === 'match,nothing', 'the series’ dialog');
  assert.equal(c.requests(DIALOG).at(-1)!.variables.id, 'p1');
  await c.close();
});

test('a title without a match, or kept by hand, has no choice', async () => {
  for (const id of ['h3', 'h4']) {
    const server = await fresh();
    const c = await openConsole(`/katalog/item/${id}?open=match`, server.answer);
    await c.until(() => c.dialog() && cands(c).length, 'the matches');
    assert.deepEqual(switches(c), []);
    assert.deepEqual(footer(c), ['cancel', 'match']);
    await c.close();
  }
});

test('file with another match: it is sent with fileWrong and what was seen', async () => {
  const { c } = await attention();
  await fromRow(c, 'Harbour Lights');
  await c.until(() => cands(c).length === 3, 'the matches');
  await press(c, 'file');
  await press(c, 'match');
  await c.until(() => !c.dialog(), 'matched');
  const sent = c.requests(IDENTIFY);
  assert.equal(sent.length, 1);
  assert.match(sent[0].query, /fileWrong: true/);
  assert.deepEqual(sent[0].variables, { id: 'h1', tmdbId: 990211, seen: 'seen-h1-1-MATCHED-open' });
  await c.close();
});

const titleBox = (c: Console) => c.all('input', c.dialog()!).at(-1) as HTMLInputElement;
const checked = (c: Console) => c.all('input[type="checkbox"]', c.dialog()!).map((b) => (b as HTMLInputElement).checked);

async function removeFile(c: Console) {
  await fromRow(c, 'Harbour Lights');
  await press(c, 'file');
  await press(c, 'remove file');
  await c.until(() => c.dialog() && /delete Harbour Lights/.test(c.text(c.dialog())) && checked(c).length === 2, 'the delete dialog');
  await c.until(() => checked(c)[0], 'the files ticked');
}

test('remove file: the dialog delete with the files ticked and the title to type; it says that the file was wrong', async () => {
  const { c } = await attention();
  await removeFile(c);
  assert.deepEqual(checked(c), [true, false]);
  assert.doesNotMatch(c.dialog()!.outerHTML, /original\.mkv|movies\/|versions\//);
  assert.equal(inDialog(c, /^delete \+ files$/)!.hasAttribute('disabled'), true);
  await c.type(titleBox(c), 'Harbour Lights');
  await press(c, 'delete + files');
  await c.until(() => !c.dialog() && c.text().includes('file removed'), 'removed');
  const sent = c.requests(REMOVE);
  assert.equal(sent.length, 1);
  assert.match(sent[0].query, /fileWrong: true/);
  assert.deepEqual(sent[0].variables, { id: 'h1', f: true, p: false, n: 0, seen: 'seen-h1-1-MATCHED-open' });
  await c.until(() => rows(c).length === 2, 'the row gone');
  await c.until(() => document.activeElement === c.button('match by hand', rows(c)[0]), 'the focus on the next row');
  await c.close();
});

test('remove file with several files: what goes says how many, and the files are asked to go', async () => {
  const several = { items: 1, seasons: 0, episodes: 0, files: 3, packages: 1, onlyCopies: [], unlinked: [], kept: [], refused: null };
  const done = { deleted: true, itemsRemoved: 1, filesRemoved: 3, packagesRemoved: 0, errors: [], onlyCopies: [] };
  const { c } = await attention('', (s) => (a) => {
    if (/removalPreview/.test(a.query)) return { data: { removalPreview: several } };
    if (REMOVE.test(a.query)) return { data: { deleteItem: done } };
    return s(a);
  });
  await removeFile(c);
  assert.ok(facts(c).includes('media files 3'), facts(c).join());
  assert.ok(facts(c).includes('packages kept'), facts(c).join());
  await c.type(titleBox(c), 'Harbour Lights');
  await press(c, 'delete + files');
  await c.until(() => !c.dialog() && c.text().includes('file removed'), 'removed');
  assert.deepEqual(c.requests(REMOVE).map((a) => [a.variables.f, a.variables.p]), [[true, false]]);
  await c.close();
});

test('a removal refused as changed: match changed, and reload is the match dialog read anew', async () => {
  const { c } = await attention('', (s) => instead(s, REMOVE, () => refusal('MATCH_CHANGED')));
  await removeFile(c);
  await c.type(titleBox(c), 'Harbour Lights');
  await press(c, 'delete + files');
  await c.until(() => banners(c, c.dialog()!).some((t) => /match changed/.test(t)), 'changed');
  assert.equal(inDialog(c, 'delete + files')!.hasAttribute('disabled'), true);
  await press(c, 'reload');
  await c.until(() => c.dialog() && c.find('.kat__beside', c.dialog()!), 'the match dialog');
  assert.equal(c.requests(DIALOG).filter((a) => !/viewers/.test(a.query)).length, 2);
  await c.close();
});

test('a removal refused with words that name a path shows none of them', async () => {
  const { c } = await attention('', (s) => instead(s, REMOVE, () => refusal('FOLDER_NOT_THERE', 'the folder /var/lib/katalog/movies/aa is missing')));
  await removeFile(c);
  await c.type(titleBox(c), 'Harbour Lights');
  await press(c, 'delete + files');
  await c.until(() => banners(c, c.dialog()!).length, 'refused');
  assert.doesNotMatch(c.dialog()!.outerHTML, /var\/lib|movies\/aa/);
  await c.close();
});

test('remove file on a title’s page leads to its list, which says what was removed', async () => {
  const server = await fresh();
  const c = await openConsole('/katalog/item/h2', server.answer);
  await c.until(() => c.button('match by hand'), 'the page');
  await c.click(c.button('match by hand'));
  await c.until(() => c.dialog() && c.find('.kat__beside', c.dialog()!), 'the dialog');
  await press(c, 'file');
  await press(c, 'remove file');
  await c.until(() => c.dialog() && checked(c)[0], 'the delete dialog');
  await c.type(titleBox(c), 'The Glass Coast');
  await press(c, 'delete + files');
  await c.until(() => !c.dialog() && window.location.pathname === '/katalog/movies', 'the list');
  await c.until(() => /removed 1 item from the catalog/.test(c.text()), 'what was removed');
  await c.close();
});

test('needs attention with nothing but matches to check is not empty; without any, nothing needs attention', async () => {
  const quiet = (s: Answer): Answer => (a) => {
    if (/processingOverview/.test(a.query) && !/failedTotal \}/.test(a.query)) return { data: { processingOverview: { failed: [], failedTotal: 0, retry: { available: true, maxAttempts: 3 } } } };
    if (/processingOverview/.test(a.query)) return { data: { processingOverview: { failedTotal: 0 } } };
    if (/libraryCompliance/.test(a.query)) return { data: { libraryCompliance: { evaluatedAt: null, evaluating: false, checkedTitles: 0, matching: { titles: 0 }, summary: [] } } };
    return s(a);
  };
  const some = await attention('', quiet);
  await some.c.until(() => rows(some.c).length === 3, 'the rows');
  assert.doesNotMatch(some.c.text(), /nothing needs attention/);
  await some.c.until(() => some.c.find('[aria-label="needs attention, 3"]'), 'the count');
  await some.c.close();
  const none = await attention('nochecks', quiet);
  await none.c.until(() => none.c.text().includes('nothing needs attention'), 'empty');
  await none.c.close();
});
