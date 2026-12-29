import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, mock, test, type TestContext } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';
import { READ_LIMIT_MS } from './steady.ts';

// K.C38: finished titles in the view storages, its table moves, the dialog's
// plan and a title's move, driven against the harness's stand-in
// (harness/moves.mjs). A stand-in keeps what is moved and ended, so a test
// that changes has its own.

type Server = Awaited<ReturnType<typeof standIn>>;
const STATES = ['', 'storages', 'storagesone', 'moves', 'movesmany', 'movesdown', 'oldmoves', 'old'] as const;
const servers: Record<string, Server> = {};
const own: Record<string, Server> = {};
const OWN = [
  ['end', 'moves'],
  ['save', 'moves'],
  ['order', 'moves'],
  ['link', 'moves'],
] as const;
before(async () => {
  for (const state of STATES) servers[state] = await standIn(state);
  for (const [name, state] of OWN) own[name] = await standIn(state);
});
after(() => [...Object.values(servers), ...Object.values(own)].forEach((s) => s.stop()));
// the re-reads come only when a test says so
beforeEach(() => mock.timers.enable({ apis: ['setInterval'] }));
afterEach(() => mock.timers.reset());

const PATH = '/katalog-manage/storages';
const LIST = /query Storages\b/;
const PASSING = /query StoragesPassing\b/;
const MOVES = /query StorageMoves\b/;
const PLAN = /query StoragePassPlan\b/;
const MOVING = /query ItemMoving\b/;
const MOVE_PLAN = /query MovePlan\b/;
const END = /mutation EndMove\b/;
const MOVE = /mutation MoveTitle\b/;
const SAVE = /mutation UpdateStorage\b/;
const TABLE = 'table[aria-label="storages"]';
const MOVES_TABLE = 'table[aria-label="moves"]';

const rows = (c: Console) => c.all(`${TABLE} tbody tr[data-nc-item]`);
const cells = (c: Console, row: number) => Array.from(rows(c)[row].children).map((td) => c.text(td as Element));
const columns = (c: Console, table = TABLE) => c.all(`${table} thead th`).map((th) => c.text(th)).filter(Boolean);
const moves = (c: Console) => c.all(`${MOVES_TABLE} tbody tr[data-nc-item]`);
const moveCells = (c: Console, row: number) => Array.from(moves(c)[row].children).map((td) => c.text(td as Element));
const titles = (c: Console) => moves(c).map((r) => c.text(r.children[0] as Element));
const section = (c: Console) => c.find('section[aria-label="moves"]');
const count = (c: Console) => c.text(c.find('.nc-filterbar__count', section(c)!));
const footer = (c: Console) => c.text(c.find('.kat__more', section(c)!));
const filter = (c: Console, label: 'storage' | 'state') => c.field(label, section(c)!);
const options = (c: Console, select: Element) => c.all('option', select).map((o) => c.text(o));
const toasts = (c: Console) => c.all('.nc-toast').map((t) => c.text(t)).join(' ');
const inDialog = (c: Console, name: string) => c.button(name, c.dialog()!) as HTMLButtonElement;
const search = () => window.location.search;
const focused = () => document.activeElement as HTMLElement | null;
const back = () => document.dispatchEvent(new window.Event('visibilitychange'));
const factsOf = (c: Console, label: string, within?: Element) => c.text(c.find(`[aria-label="${label}"]`, within));

const open = async (answer: (a: Asked) => Answered | Promise<Answered>, at = PATH) => {
  const c = await openConsole(at, answer);
  await c.until(() => c.find(TABLE) && columns(c).includes('finished titles'), 'the storages and their finished titles');
  return c;
};
const withMoves = async (answer: (a: Asked) => Answered | Promise<Answered>, at = PATH) => {
  const c = await open(answer, at);
  await c.until(() => moves(c).length, 'the moves');
  return c;
};
const edit = async (c: Console, storage: string) => {
  await c.click(c.button(`actions for ${storage}`));
  await c.click(c.button('edit'));
  await c.until(() => c.dialog(), 'the edit dialog');
};

// ---- the table of storages

test('the columns finished titles, to go and not moved stand after when full, “—” where the titles stay', async () => {
  const c = await open(servers.moves.answer);
  assert.deepEqual(columns(c).slice(7), ['when full', 'finished titles', 'to go', 'not moved', 'titles']);
  assert.deepEqual(cells(c, 0).slice(8, 11), ['stay', '—', '—']);
  assert.deepEqual(cells(c, 1).slice(8, 11), ['media', '14', '2']);
  assert.deepEqual(cells(c, 2).slice(8, 11), ['stay', '—', '—']);
  await c.close();
});

test('not moved above 0 is in the warning colour, and both numbers above 0 are links that set the filters', async () => {
  const c = await open(own.link.answer);
  await c.until(() => moves(c).length, 'the moves');
  const notMoved = c.find('.kat__warn a', rows(c)[1])!;
  assert.equal(notMoved.getAttribute('aria-label'), 'fast not moved 2');
  assert.equal(c.all('.kat__warn', c.find(TABLE)!).length, 1, 'no warning for “—”');
  const seen: Element[] = [];
  window.HTMLElement.prototype.scrollIntoView = function (this: Element) {
    seen.push(this);
  };

  await c.click(notMoved);
  assert.equal(search(), '?storage=fast&state=stays');
  await c.until(() => moves(c).length === 2, 'what is not moved');
  assert.deepEqual(titles(c), ['Harrow Fen', 'Chapter 2']);
  await c.until(() => seen.includes(section(c)!), 'the table brought into view');
  assert.equal(focused()?.textContent?.includes('moves'), true, 'the table’s heading has the focus');
  assert.equal(filter(c, 'storage').value, 'fast');
  assert.equal(filter(c, 'state').value, 'stays');

  seen.length = 0;
  await c.click(c.find('a[aria-label="fast to go 14"]', rows(c)[1])!);
  assert.equal(search(), '?storage=fast&state=to-go');
  await c.until(() => moves(c).length === 14, 'what is to go');
  assert.equal(moveCells(c, 0)[3], 'to go');
  assert.equal(c.all(`${MOVES_TABLE} button[aria-label^="actions for"]`).length, 0, 'a title to go has no move to end');
  assert.equal(seen.length, 1);
  // the same link again brings it into view again
  await c.click(c.find('a[aria-label="fast to go 14"]', rows(c)[1])!);
  assert.equal(seen.length, 2);
  await c.close();
});

// ---- the table moves

test('the table moves: its columns, each state and reason, the file of one that stays, a removed title', async () => {
  const c = await withMoves(servers.moves.answer);
  assert.deepEqual(columns(c, MOVES_TABLE), ['title', 'from', 'to', 'state', 'waits for', 'size', 'done']);
  assert.equal(count(c), '10');
  assert.equal(footer(c), '10 of 10');
  assert.deepEqual(moveCells(c, 0).slice(0, 7), ['Vellmar Station', 'fast', 'media', 'copying', '—', '2.6 GB', '40 %']);
  assert.deepEqual(moveCells(c, 1).slice(3, 7), ['checking', '—', '7.4 GB', '96 %']);
  assert.deepEqual(
    moves(c).slice(2, 6).map((_, i) => moveCells(c, i + 2).slice(3, 5)),
    [['waiting', 'turn'], ['waiting', 'work'], ['waiting', 'room'], ['waiting', 'large: not mounted']],
  );
  assert.match(moveCells(c, 6)[3], /^warning: stays$/);
  assert.equal(moveCells(c, 6)[4], 'damagedversions/91ab44d2-7c0e-4f5a-9b1d-6e2a8c3f0d17/original.mkv');
  assert.equal(moveCells(c, 7)[4], 'ended');
  assert.match(moveCells(c, 8)[3], /moved$/);
  assert.equal(titles(c)[9], 'not in catalog');
  assert.ok(!c.find('a', moves(c)[9].children[0] as Element), 'no page to link to');
  assert.equal(c.find('a', moves(c)[0])!.getAttribute('href'), '/katalog/item/m002');
  assert.doesNotMatch(c.text(), /COPYING|NO_ROOM|NOT_MOUNTED|DAMAGED|TO_GO/);
  await c.close();
});

test('the menu of a row that isn’t switched has end move; moved, ended and to go have none', async () => {
  const c = await withMoves(servers.moves.answer);
  const menus = moves(c).map((r) => !!c.find('button[aria-label^="actions for"]', r));
  assert.deepEqual(menus, [true, true, true, true, true, true, true, false, false, false]);
  await c.click(c.button('actions for Vellmar Station'));
  assert.deepEqual(c.all('[role="menuitem"]').map((i) => c.text(i)), ['end move']);
  await c.close();
});

test('each filter: storage, from or to it; each state; both with all, in the page’s address', async () => {
  const c = await withMoves(servers.moves.answer);
  assert.deepEqual(options(c, filter(c, 'storage')), ['all', 'media', 'fast', 'large']);
  assert.deepEqual(options(c, filter(c, 'state')), ['all', 'copying', 'checking', 'waiting', 'moved', 'stays', 'to go']);
  await c.type(filter(c, 'storage'), 'large');
  assert.equal(search(), '?storage=large');
  await c.until(() => moves(c).length === 2 && count(c) === '2 of 10', 'large');
  assert.deepEqual(titles(c), ['The Quiet Ferry', 'Lantern Court']);
  await c.type(filter(c, 'storage'), '');
  assert.equal(search(), '');
  for (const [state, n] of [['copying', 1], ['checking', 1], ['waiting', 4], ['moved', 2], ['stays', 2], ['to-go', 14]] as const) {
    await c.type(filter(c, 'state'), state);
    assert.equal(search(), `?state=${state}`);
    await c.until(() => moves(c).length === n, state);
  }
  // the titles still to go are no moves: no “of” them
  assert.equal(count(c), '14');
  await c.click(c.button('clear all', section(c)!));
  assert.equal(search(), '');
  await c.until(() => moves(c).length === 10, 'all');
  await c.close();
});

test('a filter in the address is asked; one it doesn’t have is left aside; none that matches is “no matches”', async () => {
  const c = await withMoves(servers.moves.answer, `${PATH}?storage=nowhere&state=stays`);
  assert.equal(moves(c).length, 2);
  assert.equal(filter(c, 'storage').value, '');
  await c.close();
  const d = await open(servers.moves.answer, `${PATH}?storage=large&state=moved`);
  await d.until(() => /no matches/.test(d.text(section(d))), 'nothing matches');
  assert.equal(count(d), '0 of 10');
  await d.click(d.button('clear filters', section(d)!));
  await d.until(() => moves(d).length === 10, 'all');
  assert.equal(search(), '');
  await d.close();
});

test('the table stands there once there is one move or a filter is set', async () => {
  const c = await open(servers.storages.answer);
  await c.until(() => c.requests(MOVES).length, 'the moves asked');
  await c.note({ type: 'x' });
  assert.ok(!section(c));
  await c.close();
  const d = await open(servers.storages.answer, `${PATH}?state=waiting`);
  await d.until(() => section(d) && /no matches/.test(d.text(section(d))), 'the table with its filter');
  // the filter taken back with nothing to show: the table goes, and the focus
  // does not fall out of the page
  const clear = d.button('clear filters', section(d)!)!;
  clear.focus();
  await d.click(clear);
  await d.until(() => !section(d), 'gone');
  assert.equal(d.text(focused()), 'storages');
  await d.close();
});

test('1,200 moves: 50 rows, the count, and 50 more', async () => {
  const c = await withMoves(servers.movesmany.answer);
  assert.equal(moves(c).length, 50);
  assert.equal(count(c), '1,200');
  assert.equal(footer(c), '50 of 1,200show 50 more');
  await c.click(c.button('show 50 more', section(c)!));
  await c.until(() => moves(c).length === 100, 'the next page');
  assert.deepEqual(c.requests(MOVES).at(-1)!.variables, { storage: null, state: null, first: 50, after: 'c50', filtered: false });
  // read again: as many rows as were shown
  mock.timers.tick(30_000);
  await c.until(() => c.requests(MOVES).at(-1)!.variables.first === 100, 'read again');
  await c.note({ type: 'x' });
  assert.equal(moves(c).length, 100);
  await c.close();
});

// ---- end move

test('end move sends at once, says “Move ended” and the row goes; one of finished titles stays as ended', async () => {
  const c = await withMoves(own.end.answer);
  const reads = c.requests(PASSING).length;
  // one an admin ordered goes
  await c.click(c.button('actions for The Quiet Ferry'));
  await c.click(c.button('end move'));
  await c.until(() => moves(c).length === 9, 'the row is gone');
  assert.deepEqual(c.requests(END).map((a) => a.variables), [{ itemId: 'm006' }]);
  await c.until(() => /Move ended/.test(toasts(c)), 'the toast');
  await c.until(() => c.requests(PASSING).length > reads, 'the storages read again');
  // the focus is on a row of the table, not lost
  await c.until(() => section(c)!.contains(focused()), 'the focus stays in the table');
  // one of the finished titles stays, as ended
  await c.click(c.button('actions for North of the Weir'));
  await c.click(c.button('end move'));
  await c.until(() => moveCells(c, 2)[4] === 'ended', 'stays as ended');
  assert.ok(!c.button('actions for North of the Weir'));
  await c.until(() => cells(c, 1)[10] === '3', 'one more not moved');
  await c.close();
});

const banner = async (c: Console, within: Element) => {
  const found = c.find('.nc-strip', within)!;
  const details = c.button(/details/, found);
  if (details) await c.click(details);
  return c.text(found);
};

const REFUSALS = [
  ['STORAGE_PASSES_ON', 'The finished titles of “fast” go to “media”: the title would go back.'],
  ['STORAGE_FULL', 'The title is larger than the storage takes.'],
  ['STORAGE_AWAY', 'The storage “fast” is away. Nothing was changed.'],
  ['NOT_FOUND', 'No move of this title waits or runs.'],
  ['UNAVAILABLE', 'The catalog’s titles can’t be moved until its database is updated.'],
] as const;
const refusing = (server: Server, what: RegExp, code: string, message: string) => async (a: Asked): Promise<Answered> =>
  what.test(a.query) ? { errors: [{ message, extensions: { code } }] } : server.answer(a);

test('end move refused: the server’s sentence on the page under details, the row as it was', async () => {
  for (const [code, message] of REFUSALS) {
    const c = await withMoves(refusing(servers.moves, END, code, message));
    await c.click(c.button('actions for Salt and Cinder'));
    await c.click(c.button('end move'));
    await c.until(() => /couldn’t end the move/.test(c.text()), code);
    const said = await banner(c, c.find('.kat__storages')!);
    assert.ok(said.includes(message), said);
    assert.doesNotMatch(said, /server problem/);
    assert.ok(c.button('actions for Salt and Cinder'), 'the row stays');
    assert.doesNotMatch(toasts(c), /Move ended/);
    await c.close();
  }
  const busy = await withMoves(refusing(servers.moves, END, 'CATALOG_BUSY', 'The catalog is busy.'));
  await busy.click(busy.button('actions for Salt and Cinder'));
  await busy.click(busy.button('end move'));
  await busy.until(() => /catalog busy/.test(busy.text()), 'busy is said as everywhere');
  await busy.close();
});

test('end move pressed again while the first is out sends once', async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const c = await withMoves(async (a) => {
    if (!END.test(a.query)) return servers.moves.answer(a);
    await held;
    return { data: { endMove: true } };
  });
  for (let n = 0; n < 2; n++) {
    await c.click(c.button('actions for Salt and Cinder'));
    await c.click(c.button('end move'));
  }
  assert.equal(c.requests(END).length, 1);
  release();
  await c.until(() => /Move ended/.test(toasts(c)), 'ended');
  await c.close();
});

// ---- read again

test('read again with the storages, on the catalog’s stream and when the window comes back; menu and filter stay', async () => {
  const c = await withMoves(servers.moves.answer, `${PATH}?state=waiting`);
  await c.click(c.button('actions for Salt and Cinder'));
  const reads = () => c.requests(MOVES).length;
  let was = reads();
  mock.timers.tick(30_000);
  await c.until(() => reads() === was + 1, 'every 30 seconds');
  await c.note({ type: 'x' });
  assert.ok(c.button('end move'), 'the menu stays open');
  assert.equal(filter(c, 'state').value, 'waiting');
  await c.press('Escape');
  was = reads();
  back();
  await c.until(() => reads() > was, 'back to the front');
  await c.note({ type: 'x' });
  was = reads();
  await c.until(() => reads() > was, 'the catalog changed');
  assert.equal(moves(c).length, 4);
  // out of sight nothing is read by the clock; a read still out would hold it
  // back by itself, so none is
  await pause(c);
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  was = reads();
  mock.timers.tick(30_000);
  await pause(c);
  assert.equal(reads(), was);
  await c.close();
});

// time for what was answered to arrive, and for what would be asked to be
const pause = (c: Console, ms = 600) => {
  const end = Date.now() + ms;
  return c.until(() => Date.now() > end, 'a moment');
};

// the 30 seconds of every read that is still out, on demand
function limits(t: TestContext) {
  const [real, clear] = [globalThis.setTimeout, globalThis.clearTimeout];
  const held = new Map<unknown, () => void>();
  globalThis.setTimeout = ((run: () => void, ms?: number, ...args: unknown[]) => {
    if (ms !== READ_LIMIT_MS) return real(run, ms, ...args);
    const handle = real(() => {}, 0);
    held.set(handle, run);
    return handle;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((handle: Parameters<typeof clear>[0]) => {
    held.delete(handle);
    clear(handle);
  }) as typeof clearTimeout;
  t.after(() => {
    globalThis.setTimeout = real;
    globalThis.clearTimeout = clear;
  });
  return () => {
    const out = [...held.values()];
    held.clear();
    out.forEach((run) => run());
  };
}

test('moves that can’t be read say so with try again; rows read before stay under a warning; 30 s is the limit', async (t) => {
  const c = await open(servers.movesdown.answer);
  await c.until(() => /couldn’t load the moves/.test(c.text()), 'the failed state');
  assert.ok(c.button('try again', section(c)!));
  await c.close();

  const thirtySeconds = limits(t);
  let hangs = false;
  const d = await withMoves((a) => (MOVES.test(a.query) && hangs ? new Promise<Answered>(() => {}) : servers.moves.answer(a)));
  hangs = true;
  const asked = d.requests(MOVES).length;
  mock.timers.tick(30_000);
  await d.until(() => d.requests(MOVES).length === asked + 1, 'read again');
  thirtySeconds();
  await d.until(() => /couldn’t refresh the moves/.test(d.text()), 'the warning');
  assert.equal(moves(d).length, 10, 'the rows stay');
  hangs = false;
  await d.click(d.button('try again', section(d)!));
  await d.until(() => !/couldn’t refresh the moves/.test(d.text()), 'read');
  assert.equal(moves(d).length, 10);
  await d.close();
});

test('finished titles that can’t be read are said over the table, which stays as it was', async () => {
  let down = false;
  const c = await open(async (a) => (PASSING.test(a.query) && down ? { status: 502 } : servers.moves.answer(a)));
  down = true;
  mock.timers.tick(30_000);
  await c.until(() => /couldn’t refresh the storages/.test(c.text()), 'the warning');
  assert.ok(columns(c).includes('to go'), 'what was read stays');
  await c.close();
});

// ---- older catalogs, one storage

test('a katalog-manager without moves: the page is as before, without an error or an empty table, and asked once', async () => {
  const answered = { passing: 0 };
  const c = await openConsole(`${PATH}?storage=fast&state=stays`, async (a) => {
    const r = await servers.oldmoves.answer(a);
    if (PASSING.test(a.query)) answered.passing++;
    return r;
  });
  await c.until(() => rows(c).length === 3 && answered.passing, 'the storages');
  await c.note({ type: 'x' });
  mock.timers.tick(30_000);
  back();
  const lists = c.requests(LIST).length;
  await c.until(() => c.requests(LIST).length > lists, 'read again');
  await c.note({ type: 'x' });
  assert.deepEqual(columns(c), ['name', 'state', 'new titles', 'size', 'free', 'promised', 'leaves free', 'when full', 'titles']);
  assert.ok(!section(c));
  assert.equal(c.requests(PASSING).length, 1);
  assert.equal(c.requests(MOVES).length, 0);
  assert.doesNotMatch(c.text(), /couldn’t|finished titles|not moved|no matches/);
  // and its dialog is as before, its save the one an older catalog takes
  await edit(c, 'fast');
  assert.doesNotMatch(c.text(c.dialog()), /finished titles/);
  await c.type(c.field('leaves free', c.dialog()!), '6');
  await c.click(inDialog(c, 'save changes'));
  await c.until(() => !c.dialog(), 'saved');
  assert.doesNotMatch(c.requests(SAVE)[0].query, /finishedTo/);
  await c.close();
});

test('with one storage nothing of the finished titles or the moves shows', async () => {
  const c = await openConsole(PATH, servers.storagesone.answer);
  await c.until(() => c.find(TABLE) && rows(c).length === 1 && c.requests(PASSING).length, 'the storage');
  await c.note({ type: 'x' });
  assert.ok(!columns(c).includes('finished titles'));
  assert.ok(!section(c));
  assert.equal(c.requests(MOVES).length, 0);
  await c.close();
  // and where the one storage is said to keep its titles, a filter in the
  // address asks for no table either
  const said = { passing: 0 };
  const d = await openConsole(`${PATH}?state=waiting`, async (a) => {
    const r = await servers.storagesone.answer(a);
    if (!PASSING.test(a.query)) return r;
    said.passing++;
    const { storages } = r.data as { storages: Listed[] };
    return { data: { storages: storages.map((s) => ({ ...s, finishedTo: 'stay' })) } };
  });
  await d.until(() => d.find(TABLE) && rows(d).length === 1 && said.passing, 'the storage');
  await d.note({ type: 'x' });
  assert.ok(!section(d));
  assert.equal(d.requests(MOVES).length, 0);
  await d.close();
});

// ---- the dialog edit

test('finished titles offers stay and the storages whose own titles stay; stay alone where one passes on to this one', async () => {
  const c = await open(servers.moves.answer);
  await edit(c, 'fast');
  assert.deepEqual(options(c, c.field('finished titles', c.dialog()!)), ['stay', 'media', 'large']);
  assert.equal(c.field('finished titles', c.dialog()!).value, 'media');
  assert.doesNotMatch(c.text(c.dialog()), /fits/, 'the storage it opened with says no plan');
  await c.click(inDialog(c, 'cancel'));
  await edit(c, 'large');
  assert.deepEqual(options(c, c.field('finished titles', c.dialog()!)), ['stay', 'media']);
  await c.click(inDialog(c, 'cancel'));
  // fast passes its titles on to media
  await edit(c, 'media');
  assert.deepEqual(options(c, c.field('finished titles', c.dialog()!)), ['stay']);
  await c.close();
});

test('another storage chosen: titles, size, free and fits yes; fits no is a warning and save stays open', async () => {
  const c = await open(servers.moves.answer);
  await edit(c, 'fast');
  await c.type(c.field('finished titles', c.dialog()!), 'large');
  await c.until(() => /fitsyes/.test(factsOf(c, 'finished titles', c.dialog()!)), 'the plan');
  assert.equal(factsOf(c, 'finished titles', c.dialog()!), 'titles49size1.9 TBfree9 TBfitsyes');
  assert.ok(!c.find('.kat__warn', c.dialog()!));
  await c.click(inDialog(c, 'cancel'));
  await edit(c, 'large');
  await c.type(c.field('finished titles', c.dialog()!), 'media');
  await c.until(() => /fitsno/.test(factsOf(c, 'finished titles', c.dialog()!)), 'the plan that does not fit');
  assert.equal(c.text(c.find('.kat__warn', c.dialog()!)), 'no');
  assert.equal(inDialog(c, 'save changes').disabled, false);
  // back to the one it opened with: nothing would go
  await c.type(c.field('finished titles', c.dialog()!), 'stay');
  assert.doesNotMatch(c.text(c.dialog()), /fits/);
  await c.close();
});

test('the plan’s place is held while it is asked, and an answer to an earlier choice is dropped', async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const c = await open(async (a) => {
    const answered = await servers.moves.answer(a);
    if (PLAN.test(a.query) && a.variables.to === 'large') await held;
    return answered;
  });
  await edit(c, 'fast');
  const to = c.field('finished titles', c.dialog()!);
  await c.type(to, 'large');
  assert.equal(factsOf(c, 'finished titles', c.dialog()!), 'titles—no valuesize—no valuefree—no valuefits—no value');
  await c.type(to, 'stay');
  await c.type(to, 'media');
  // fast opened with media: no plan of its own
  assert.doesNotMatch(c.text(c.dialog()), /fits/);
  release();
  await c.note({ type: 'x' });
  assert.doesNotMatch(c.text(c.dialog()), /fits/, 'the late answer is nowhere');
  await c.close();

  let first: () => void = () => {};
  const slow = new Promise<void>((r) => (first = r));
  const d = await open(async (a) => {
    const answered = await servers.moves.answer(a);
    if (PLAN.test(a.query) && a.variables.to === 'large') {
      await slow;
      return { data: { storage: { passPlan: { titles: 999, sizeBytes: 1, freeBytes: 1, fits: true } } } };
    }
    return answered;
  });
  await edit(d, 'fast');
  const chosen = d.field('finished titles', d.dialog()!);
  await d.type(chosen, 'large');
  await d.type(chosen, 'stay');
  first();
  await d.note({ type: 'x' });
  assert.doesNotMatch(d.text(d.dialog()), /999/);
  await d.close();
});

test('a plan that is refused is said as the server says it, what was chosen kept; one that fails has try again', async () => {
  const sentence = 'The finished titles of “large” go on: a storage’s titles can’t go there.';
  const c = await open(refusing(servers.moves, PLAN, 'STORAGE_PASSES_ON', sentence));
  await edit(c, 'fast');
  await c.type(c.field('finished titles', c.dialog()!), 'large');
  await c.until(() => c.text(c.dialog()).includes(sentence), 'the refusal');
  assert.equal(c.field('finished titles', c.dialog()!).value, 'large');
  await c.close();
  let down = true;
  const d = await open(async (a) => (PLAN.test(a.query) && down ? { status: 502 } : servers.moves.answer(a)));
  await edit(d, 'fast');
  await d.type(d.field('finished titles', d.dialog()!), 'large');
  await d.until(() => /couldn’t load the finished titles/.test(d.text(d.dialog())), 'the failure');
  down = false;
  await d.click(inDialog(d, 'try again'));
  await d.until(() => /fitsyes/.test(d.text(d.dialog())), 'the plan');
  await d.close();
});

type Listed = { name: string; whenFull?: string | null; finishedTo?: string | null };

// the moves stand-in with its storages as change has them
const changed =
  (change: (storages: Listed[]) => Listed[]) =>
  async (a: Asked): Promise<Answered> => {
    const answered = await servers.moves.answer(a);
    if (!(LIST.test(a.query) || PASSING.test(a.query))) return answered;
    const { storages } = answered.data as { storages: Listed[] };
    return { data: { storages: change(storages) } };
  };
// fast opens with new titles going to media while it is full
const fullToMedia = (s: Listed) => (s.name === 'fast' && s.whenFull !== undefined ? { ...s, whenFull: 'media' } : s);

test('a chosen storage that is no choice any more goes back to what the dialog opened with, and nothing is sent', async () => {
  // large goes; and large starts passing its own titles on
  const cases = [
    (all: Listed[]) => all.filter((s) => s.name !== 'large'),
    (all: Listed[]) => all.map((s) => (s.name === 'large' && s.finishedTo !== undefined ? { ...s, finishedTo: 'media' } : s)),
  ];
  for (const [n, meanwhile] of cases.entries()) {
    let gone = false;
    const c = await open(changed((all) => (gone ? meanwhile(all) : all).map(fullToMedia)));
    await edit(c, 'fast');
    const full = c.field('when full', c.dialog()!);
    const to = c.field('finished titles', c.dialog()!);
    assert.deepEqual([full.value, to.value], ['media', 'media']);
    await c.type(to, 'large');
    if (n === 0) await c.type(full, 'large');
    gone = true;
    back();
    await c.until(() => to.value === 'media', 'what it opened with');
    assert.equal(full.value, 'media');
    assert.deepEqual(options(c, to), ['stay', 'media']);
    await c.click(inDialog(c, 'save changes'));
    await c.until(() => !c.dialog(), 'closed');
    assert.equal(c.requests(SAVE).length, 0, 'nothing is sent');
    await c.close();
  }
});

test('where what the dialog opened with is no choice either, new titles wait and finished ones stay', async () => {
  let gone = false;
  const c = await open(changed((all) => (gone ? all.filter((s) => s.name === 'fast') : all).map(fullToMedia)));
  await edit(c, 'fast');
  const full = c.field('when full', c.dialog()!);
  const to = c.field('finished titles', c.dialog()!);
  await c.type(full, 'large');
  await c.type(to, 'large');
  gone = true;
  back();
  await c.until(() => to.value === 'stay' && full.value === 'wait', 'stay and wait');
  await c.click(inDialog(c, 'save changes'));
  await c.until(() => c.requests(SAVE).length, 'sent');
  assert.deepEqual(c.requests(SAVE)[0].variables, { name: 'fast', whenFull: 'wait', finishedTo: 'stay' });
  await c.close();
});

test('save sends finished titles with what else changed, and the row and the table say so', async () => {
  const c = await open(own.save.answer);
  await edit(c, 'large');
  await c.type(c.field('finished titles', c.dialog()!), 'media');
  await c.click(inDialog(c, 'save changes'));
  await c.until(() => !c.dialog(), 'closed');
  assert.deepEqual(c.requests(SAVE).map((a) => a.variables), [{ name: 'large', finishedTo: 'media' }]);
  await c.until(() => cells(c, 2)[8] === 'media' && cells(c, 2)[9] === '950', 'the row');
  await c.close();
});

test('a save refused keeps what was chosen, the sentence under details', async () => {
  for (const [code, message] of [['STORAGE_PASSES_ON', 'The storage passes its titles on.'], ['UNAVAILABLE', 'Not until the database is updated.']] as const) {
    const c = await open(refusing(servers.moves, SAVE, code, message));
    await edit(c, 'large');
    await c.type(c.field('finished titles', c.dialog()!), 'media');
    await c.click(inDialog(c, 'save changes'));
    await c.until(() => /couldn’t save the storage/.test(c.text(c.dialog())), code);
    assert.ok((await banner(c, c.dialog()!)).includes(message));
    assert.equal(c.field('finished titles', c.dialog()!).value, 'media');
    await c.close();
  }
});

// ---- a title

const head = (c: Console) => c.find('.kat__obj-meta [aria-label="moves"]');
const moveButton = (c: Console) => c.button('move', c.find('[aria-label="overview"]')!) as HTMLButtonElement | null;
const title = async (answer: (a: Asked) => Answered | Promise<Answered>, at = '/katalog/item/m001') => {
  const c = await openConsole(at, answer);
  await c.until(() => c.find('[aria-label="overview"]'), 'the title');
  return c;
};
const moveDialog = async (c: Console) => {
  await c.until(() => moveButton(c), 'the button');
  await c.click(moveButton(c));
  await c.until(() => c.dialog(), 'the move dialog');
};
const sizeSaid = (c: Console) => c.until(() => /size\d/.test(c.text(c.dialog())), 'the plan');

test('a movie, an episode and a series have the button move beside storage', async () => {
  for (const at of ['/katalog/item/m001', '/katalog/item/s1e1', '/katalog/item/s1']) {
    const c = await title(servers.moves.answer, at);
    await c.until(() => moveButton(c), at);
    assert.equal(moveButton(c)!.disabled, false, at);
    assert.match(c.text(c.find('[aria-label="overview"]')), /storagefastmove/, at);
    assert.ok(!head(c), at);
    await c.close();
  }
});

test('one storage, a katalog-manager without moves or without storages: no button, no head, no error, asked once', async () => {
  for (const state of ['', 'storagesone', 'oldmoves', 'old']) {
    const answered = { moving: 0, storage: 0 };
    const c = await title(async (a) => {
      const r = await servers[state].answer(a);
      if (MOVING.test(a.query)) answered.moving++;
      if (/query ItemStorage\b/.test(a.query)) answered.storage++;
      return r;
    });
    await c.until(() => answered.moving && answered.storage, `answered (${state})`);
    await c.note({ type: 'x' });
    back();
    await c.press('Shift');
    mock.timers.tick(30_000);
    await c.press('Shift');
    assert.ok(!moveButton(c), state);
    assert.ok(!head(c), state);
    assert.doesNotMatch(c.text(), /couldn’t|moves to/, state);
    if (state === 'oldmoves') assert.match(c.text(c.find('[aria-label="overview"]')), /storagefast/);
    if (state === 'oldmoves' || state === 'old') assert.equal(c.requests(MOVING).length, 1, state);
    await c.close();
  }
});

test('while the title moves every tab says moves to and the button is closed; it goes by itself', async () => {
  // m002 copies to media in the stand-in; over: it has no move any more
  let over = false;
  const answer = async (a: Asked): Promise<Answered> => {
    if (over && MOVING.test(a.query)) return { data: { copying: { rows: [] }, checking: { rows: [] }, waiting: { rows: [] } } };
    return servers.moves.answer(a);
  };
  for (const tab of ['', '?tab=steps', '?tab=assets', '?tab=diagnostics']) {
    const c = await openConsole(`/katalog/item/m002${tab}`, answer);
    await c.until(() => head(c), `the head (${tab})`);
    assert.equal(c.text(head(c)), 'moves tomedia', tab);
    await c.close();
  }
  const c = await title(answer, '/katalog/item/m002');
  await c.until(() => moveButton(c)?.disabled && head(c), 'closed');
  const storageReads = c.requests(/query ItemStorage\b/).length;
  const itemReads = c.requests(/query Item\(/).length;
  over = true;
  mock.timers.tick(10_000);
  await c.until(() => !head(c) && !moveButton(c)!.disabled, 'the move is over');
  await c.until(() => c.requests(/query ItemStorage\b/).length > storageReads, 'the storage read again');
  await c.until(() => c.requests(/query Item\(/).length > itemReads, 'the title read again');
  await c.close();
});

test('a series says moves to while any episode moves, asked in three questions of one row each', async () => {
  const c = await title(
    async (a) => (MOVING.test(a.query) ? { data: { copying: { rows: [] }, checking: { rows: [] }, waiting: { rows: [{ to: 'large' }] } } } : servers.moves.answer(a)),
    '/katalog/item/s1',
  );
  await c.until(() => head(c), 'the head');
  assert.equal(c.text(head(c)), 'moves tolarge');
  const asked = c.requests(MOVING)[0];
  assert.deepEqual(asked.variables, { id: 's1' });
  assert.equal(asked.query.match(/storageMoves\(itemId: \$id, state: \w+, first: 1\)/g)?.length, 3);
  assert.equal(c.requests(MOVES).length, 0, 'not the whole list');
  await c.close();
});

test('a series asks again for a note of one of its episodes, a movie not for another title’s', async () => {
  const c = await title(servers.moves.answer, '/katalog/item/s1');
  await c.until(() => moveButton(c), 'asked');
  await c.note({ type: 'item', itemId: 's1e3' });
  await c.until(() => c.requests(MOVING).length === 2, 'asked again');
  await c.close();
  const m = await title(servers.moves.answer);
  await m.until(() => moveButton(m), 'asked');
  await m.note({ type: 'item', itemId: 'm002' });
  // past the 800 ms a note's read is put off
  await pause(m, 1000);
  assert.equal(m.requests(MOVING).length, 1);
  await m.close();
});

test('whether a title moves is asked every 10 s until it was answered once, without a word; then it is at rest', async () => {
  let down = true;
  const c = await title(async (a) => (MOVING.test(a.query) && down ? { status: 503 } : servers.moves.answer(a)));
  const asked = () => c.requests(MOVING).length;
  await c.until(() => asked() === 1, 'asked');
  await pause(c);
  assert.ok(!moveButton(c));
  mock.timers.tick(10_000);
  await c.until(() => asked() === 2, 'asked again');
  await pause(c);
  assert.doesNotMatch(c.text(), /couldn’t/);
  // out of sight it is not asked
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  mock.timers.tick(10_000);
  await pause(c);
  assert.equal(asked(), 2, 'hidden');
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  down = false;
  mock.timers.tick(10_000);
  await c.until(() => moveButton(c), 'the button comes');
  assert.equal(asked(), 3);
  // answered that it doesn't move: nothing more is asked
  mock.timers.tick(10_000);
  await pause(c);
  assert.equal(asked(), 3, 'at rest');
  await c.close();
});

test('a first question that is not answered in 30 s is asked again too', async (t) => {
  const thirtySeconds = limits(t);
  let hangs = true;
  const c = await title((a) => (MOVING.test(a.query) && hangs ? new Promise<Answered>(() => {}) : servers.moves.answer(a)));
  await c.until(() => c.requests(MOVING).length === 1, 'asked');
  thirtySeconds();
  await pause(c);
  hangs = false;
  mock.timers.tick(10_000);
  await c.until(() => moveButton(c), 'the button comes');
  assert.doesNotMatch(c.text(), /couldn’t/);
  await c.close();
});

test('a track has no storage to move and is not asked', async () => {
  const c = await title(servers.moves.answer, '/katalog/item/o2');
  await c.note({ type: 'x' });
  assert.equal(c.requests(MOVING).length, 0);
  await c.close();
});

test('the dialog: the other storages, size, move title; a series also says episodes', async () => {
  const c = await title(servers.moves.answer);
  await moveDialog(c);
  await sizeSaid(c);
  assert.equal(c.text(c.find('.nc-modal__title', c.dialog()!)), 'move title');
  assert.deepEqual(options(c, c.field('storage', c.dialog()!)), ['media', 'large']);
  assert.equal(factsOf(c, 'move title', c.dialog()!), 'size2.6 GB');
  assert.equal(inDialog(c, 'move title').disabled, false);
  await c.type(c.field('storage', c.dialog()!), 'large');
  await c.until(() => c.requests(MOVE_PLAN).at(-1)!.variables.storage === 'large', 'asked with each choice');
  await c.click(inDialog(c, 'cancel'));
  assert.equal(c.requests(MOVE).length, 0);
  await c.close();
  const s = await title(servers.moves.answer, '/katalog/item/s1');
  await moveDialog(s);
  await sizeSaid(s);
  assert.equal(factsOf(s, 'move title', s.dialog()!), 'size31 GBepisodes8');
  await s.close();
});

test('the plan’s place is held and move title closed while it is asked; a late answer to an earlier choice is dropped', async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const c = await title(async (a) => {
    const answered = await servers.moves.answer(a);
    if (MOVE_PLAN.test(a.query) && a.variables.storage === 'media') {
      await held;
      return { data: { movePlan: { sizeBytes: 999e9, episodes: 0 } } };
    }
    return answered;
  });
  await moveDialog(c);
  await c.until(() => c.requests(MOVE_PLAN).length, 'asked');
  assert.equal(factsOf(c, 'move title', c.dialog()!), 'size—no value');
  assert.equal(inDialog(c, 'move title').disabled, true);
  await c.type(c.field('storage', c.dialog()!), 'large');
  await sizeSaid(c);
  release();
  await c.note({ type: 'x' });
  assert.equal(factsOf(c, 'move title', c.dialog()!), 'size2.6 GB');
  await c.close();
});

test('a refusal of the plan is said as the server says it, and move title is closed', async () => {
  for (const [code, message] of REFUSALS) {
    const c = await title(refusing(servers.moves, MOVE_PLAN, code, message));
    await moveDialog(c);
    await c.until(() => c.text(c.dialog()).includes(message), code);
    assert.equal(inDialog(c, 'move title').disabled, true, code);
    assert.equal(c.field('storage', c.dialog()!).value, 'media');
    await c.close();
  }
});

test('move title says “Move added”, the head says where to, and the button closes', async () => {
  const c = await title(own.order.answer);
  await moveDialog(c);
  await sizeSaid(c);
  await c.type(c.field('storage', c.dialog()!), 'large');
  await c.until(() => c.requests(MOVE_PLAN).at(-1)!.variables.storage === 'large', 'large asked');
  await sizeSaid(c);
  await c.click(inDialog(c, 'move title'));
  await c.until(() => !c.dialog(), 'closed');
  assert.deepEqual(c.requests(MOVE).map((a) => a.variables), [{ itemId: 'm001', storage: 'large' }]);
  await c.until(() => /Move added/.test(toasts(c)), 'the toast');
  await c.until(() => head(c) && moveButton(c)!.disabled, 'moving');
  assert.equal(c.text(head(c)), 'moves tolarge');
  // the button that is closed now can't hold the focus: what it says does
  await c.until(() => head(c)!.parentElement === focused(), 'the focus');
  await c.close();
});

test('the storage stays closed while the move is sent', async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const c = await title(async (a) => {
    if (!MOVE.test(a.query)) return servers.moves.answer(a);
    await held;
    return { data: { moveTitle: [{ id: 'x' }] } };
  });
  await moveDialog(c);
  await sizeSaid(c);
  const storage = c.field('storage', c.dialog()!) as unknown as HTMLSelectElement;
  assert.equal(storage.disabled, false);
  await c.click(inDialog(c, 'move title'));
  assert.equal(storage.disabled, true);
  release();
  await c.until(() => !c.dialog(), 'closed');
  await c.close();
});

test('the dialog opens without what the page said before', async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const c = await title(async (a) => {
    if (!MOVE.test(a.query)) return servers.moves.answer(a);
    await held;
    return { errors: [{ message: 'The title is larger than the storage takes.', extensions: { code: 'STORAGE_FULL' } }] };
  });
  await moveDialog(c);
  await sizeSaid(c);
  await c.click(inDialog(c, 'move title'));
  // left while it is sent: what it is answered is the page's to say
  await c.click(inDialog(c, 'cancel'));
  release();
  await c.until(() => /couldn’t move the title/.test(c.text()), 'said on the page');
  await moveDialog(c);
  assert.doesNotMatch(c.text(), /couldn’t move the title/);
  await c.close();
});

test('a move that finds the title there already adds none: no toast, and the storage is read anew', async () => {
  let moved = false;
  const c = await title(async (a) => {
    if (MOVE.test(a.query)) {
      moved = true;
      return { data: { moveTitle: [] } };
    }
    if (moved && /query ItemStorage\b/.test(a.query)) return { data: { item: { storage: 'large' } } };
    return servers.moves.answer(a);
  });
  await moveDialog(c);
  await sizeSaid(c);
  await c.type(c.field('storage', c.dialog()!), 'large');
  await sizeSaid(c);
  const reads = c.requests(/query Item\(/).length;
  await c.click(inDialog(c, 'move title'));
  await c.until(() => !c.dialog(), 'closed');
  await c.until(() => /storagelargemove/.test(c.text(c.find('[aria-label="overview"]'))), 'where it lies');
  await c.until(() => c.requests(/query Item\(/).length > reads, 'the title read again');
  assert.doesNotMatch(toasts(c), /Move added/);
  assert.ok(!head(c));
  await c.close();
});

test('what a dialog asked and didn’t get is named: the storages, the size', async () => {
  for (const [what, asked] of [['the storages', /query MoveStorages\b/], ['the size', MOVE_PLAN]] as const) {
    let down = true;
    const c = await title(async (a) => (asked.test(a.query) && down ? { status: 502 } : servers.moves.answer(a)));
    await moveDialog(c);
    await c.until(() => c.text(c.dialog()).includes(`couldn’t load ${what}`), what);
    down = false;
    await c.click(inDialog(c, 'try again'));
    await sizeSaid(c);
    await c.close();
  }
});

test('a plan that does not come in 30 s has failed, with try again', async (t) => {
  const thirtySeconds = limits(t);
  const c = await title((a) => (MOVE_PLAN.test(a.query) ? new Promise<Answered>(() => {}) : servers.moves.answer(a)));
  await moveDialog(c);
  await c.until(() => c.requests(MOVE_PLAN).length, 'asked');
  thirtySeconds();
  await c.until(() => /couldn’t load the size/.test(c.text(c.dialog())), 'failed');
  assert.ok(inDialog(c, 'try again'));
  await c.close();
});

test('move title refused: the sentence in the dialog under details, the choice kept', async () => {
  for (const [code, message] of REFUSALS) {
    const c = await title(refusing(servers.moves, MOVE, code, message));
    await moveDialog(c);
    await sizeSaid(c);
    await c.type(c.field('storage', c.dialog()!), 'large');
    await sizeSaid(c);
    await c.click(inDialog(c, 'move title'));
    await c.until(() => /couldn’t move the title/.test(c.text(c.dialog())), code);
    const said = await banner(c, c.dialog()!);
    assert.ok(said.includes(message), said);
    assert.doesNotMatch(said, /server problem/);
    assert.equal(c.field('storage', c.dialog()!).value, 'large', code);
    assert.doesNotMatch(toasts(c), /Move added/);
    await c.close();
  }
  const busy = await title(refusing(servers.moves, MOVE, 'CATALOG_BUSY', 'The catalog is busy.'));
  await moveDialog(busy);
  await sizeSaid(busy);
  await busy.click(inDialog(busy, 'move title'));
  await busy.until(() => /catalog busy/.test(busy.text(busy.dialog())), 'busy is said as everywhere');
  await busy.close();
});
