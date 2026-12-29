import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, mock, test, type TestContext } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';
import { READ_LIMIT_MS } from './steady.ts';

// K.C37: the view storages, the storage on a title's tab details and what a
// title waits for on a storage, driven against the harness's stand-in. A
// stand-in keeps what was added and removed, so a test that changes has its
// own state. Every stand-in starts before the first console opens, which puts
// its own fetch in node's place.

type Server = Awaited<ReturnType<typeof standIn>>;
const STATES = ['', 'storages', 'storagesfull', 'storagesaway', 'storagesnosize', 'storagesbare', 'storagesone', 'storageslegacy', 'storagesnovolume', 'storagesunmounted', 'storagesdown', 'old', 'waitsroom', 'waitsaway', 'waitsmount'] as const;
const servers: Record<string, Server> = {};
// the tests that change the stand-in, each its own
const own: Record<string, Server> = {};
before(async () => {
  for (const state of STATES) servers[state] = await standIn(state);
  for (const [name, state] of [['add', 'storages'], ['edit', 'storages'], ['remove', 'storagesbare'], ['first', 'storagesone'], ['focus', 'storages'], ['stays', 'storages']]) own[name] = await standIn(state);
});
after(() => [...Object.values(servers), ...Object.values(own)].forEach((s) => s.stop()));
// the re-read comes only when a test says so
beforeEach(() => mock.timers.enable({ apis: ['setInterval'] }));
afterEach(() => mock.timers.reset());

const PATH = '/katalog-manage/storages';
const LIST = /query Storages\b/;
const PROBE = /query StoragesPage\b/;
const SEND = /mutation (Add|Update|Remove)Storage\b/;
const TABLE = 'table[aria-label="storages"]';
const rows = (c: Console) => c.all(`${TABLE} tbody tr[data-nc-item]`);
const cells = (c: Console, row: number) => Array.from(rows(c)[row].children).map((td) => c.text(td as Element));
const columns = (c: Console) => c.all(`${TABLE} thead th`).map((th) => c.text(th)).filter(Boolean);
const nav = (c: Console) => c.all('.nc-sidenav__name').map((n) => c.text(n));
const menuOf = (c: Console, name: string) => c.button(`actions for ${name}`);
const toasts = (c: Console) => c.all('.nc-toast').map((t) => c.text(t)).join(' ');
const inDialog = (c: Console, name: string | RegExp) => c.button(name, c.dialog()!) as HTMLButtonElement;
const boxOf = (c: Console) => c.find('input[type="checkbox"]', c.dialog()!) as HTMLInputElement;
const path = () => window.location.pathname;

const open = async (answer: (a: Asked) => Answered | Promise<Answered>, at = PATH) => {
  const c = await openConsole(at, answer);
  await c.until(() => c.find(TABLE) && rows(c).length, 'the storages');
  return c;
};
const menu = async (c: Console, storage: string, item: 'edit' | 'remove') => {
  await c.click(menuOf(c, storage));
  await c.click(c.button(item));
  await c.until(() => c.dialog(), `the ${item} dialog`);
};
const addDialog = async (c: Console) => {
  await c.click(c.button('add storage'));
  await c.until(() => c.dialog(), 'the add dialog');
};
// the stand-in, its mutations refused with the code
const refusing = (server: Server, code: string, message: string) => async (a: Asked): Promise<Answered> => {
  if (!SEND.test(a.query)) return server.answer(a);
  return { errors: [{ message, path: ['updateStorage'], extensions: { code } }] };
};

// ---- where the page is

test('with a further volume and layout v2 the navigation has storages after libraries', async () => {
  for (const state of ['storages', 'storagesone']) {
    const c = await openConsole('/katalog-manage/settings', servers[state].answer);
    await c.until(() => nav(c).includes('storages'), `storages in the navigation (${state})`);
    assert.deepEqual(nav(c).slice(-3), ['libraries', 'storages', 'settings'], state);
    await c.close();
  }
});

// the server's answers, counted as they come in: what a page leaves out can be
// told only once the answer it would be drawn from is there
const counting = (answer: (a: Asked) => Answered | Promise<Answered>, what: RegExp) => {
  const seen = { answers: 0 };
  return {
    seen,
    answer: async (a: Asked) => {
      try {
        return await answer(a);
      } finally {
        if (what.test(a.query)) seen.answers++;
      }
    },
  };
};

test('with one storage, layout legacy, no further volume or an older katalog-manager the navigation is as before', async () => {
  for (const state of ['', 'storageslegacy', 'storagesnovolume', 'old']) {
    const probed = counting(servers[state].answer, /query (StoragesPage|StorageVolumes)\b/);
    const c = await openConsole('/katalog-manage/settings', probed.answer);
    // one storage and layout v2: the volumes are asked too
    const answers = state === 'storagesnovolume' ? 2 : 1;
    await c.until(() => probed.seen.answers === answers && c.text().includes('new setting'), `settled (${state})`);
    // the answer is in: give the page its turn to draw it
    await c.note({ type: 'x' });
    assert.deepEqual(nav(c), ['needs attention', 'scans', 'activity', 'processing', 'rules', 'leftovers', 'libraries', 'settings'], state || 'one storage');
    await c.close();
  }
});

test('where there is no page its address answers as an unknown one: no error, no empty view', async () => {
  for (const state of ['', 'storageslegacy', 'storagesnovolume', 'old']) {
    const c = await openConsole('/katalog-manage/nothing-here', servers[state].answer);
    await c.until(() => /\/(attention|scans)$/.test(path()), 'where an unknown address leads');
    const unknown = path();
    await c.close();
    const d = await openConsole(PATH, servers[state].answer);
    await d.until(() => path() === unknown, `led away (${state || 'one storage'})`);
    assert.ok(!d.find(TABLE), state);
    assert.doesNotMatch(d.text(), /storage|couldn’t load/, state);
    assert.equal(d.requests(LIST).length, 0, state);
    await d.close();
  }
});

test('while it is not known yet the address waits; where it can’t be asked it says so, and try again asks again', async () => {
  let down = true;
  const c = await openConsole(PATH, async (a) => (PROBE.test(a.query) && down ? { status: 502 } : servers.storages.answer(a)));
  await c.until(() => /couldn’t load the storages/.test(c.text()), 'the failed state');
  assert.equal(path(), PATH);
  down = false;
  await c.click(c.button('try again'));
  await c.until(() => rows(c).length === 2, 'the storages');
  await c.close();
});

test('a later read of what the page is decided from that fails keeps the page', async () => {
  let down = false;
  const probed = counting(async (a) => (PROBE.test(a.query) && down ? { status: 502 } : servers.storages.answer(a)), PROBE);
  const c = await open(probed.answer);
  await c.until(() => probed.seen.answers, 'the first answer');
  const answers = probed.seen.answers;
  down = true;
  document.dispatchEvent(new window.Event('visibilitychange'));
  await c.until(() => probed.seen.answers > answers, 'asked again, and answered');
  await c.note({ type: 'x' });
  assert.ok(nav(c).includes('storages'));
  assert.equal(path(), PATH);
  await c.close();
});

// ---- the table

test('the columns of the spec, without originals, and a row for each storage, the first one first', async () => {
  const c = await open(servers.storages.answer);
  await c.until(() => columns(c).includes('finished titles'), 'the finished titles');
  assert.deepEqual(columns(c), ['name', 'state', 'new titles', 'size', 'free', 'promised', 'leaves free', 'when full', 'finished titles', 'to go', 'not moved', 'titles']);
  assert.deepEqual(cells(c, 0).slice(0, 12), ['media', 'warning: nearly full', 'no', '8 TB', '130 GB', '0 MB', '1 %', '—', 'stay', '—', '—', '10,614']);
  assert.deepEqual(cells(c, 1).slice(0, 12), ['fast', 'connected', 'yes', '2 TB', '1.4 TB', '42 GB', '5 %', 'wait', 'stay', '—', '—', '46']);
  await c.close();
});

test('full is a warning and names the storage new titles go to meanwhile', async () => {
  const c = await open(servers.storagesfull.answer);
  assert.deepEqual([cells(c, 1)[1], cells(c, 1)[7]], ['warning: full', 'media']);
  await c.close();
});

test('away is critical, with since when in the line under it', async () => {
  const c = await open(servers.storagesaway.answer);
  const state = rows(c)[1].children[1] as HTMLElement;
  assert.match(c.text(state), /^(critical|error): away/);
  const time = c.find('time', state);
  assert.ok(time, 'since when');
  const since = ((await servers.storagesaway.answer({ query: 'query Storages { storages { since } }', variables: {} })).data as { storages: { since: string }[] }).storages[1].since;
  assert.equal(time!.getAttribute('datetime'), since);
  assert.equal(c.find('time', rows(c)[0].children[1] as Element), null, 'no date for a storage that is there');
  await c.close();
});

test('a storage that never said its size shows a dash for size and free', async () => {
  const c = await open(servers.storagesnosize.answer);
  assert.deepEqual([cells(c, 1)[3], cells(c, 1)[4], cells(c, 1)[5]], ['—', '—', '42 GB']);
  await c.close();
});

test('the one storage of an installation has no state to say and no menu', async () => {
  const c = await open(servers.storagesone.answer);
  assert.equal(rows(c).length, 1);
  assert.deepEqual(cells(c, 0).slice(0, 9), ['media', '—', '—', '8 TB', '2.2 TB', '—', '—', '—', '10,614']);
  assert.ok(!menuOf(c, 'media'));
  await c.close();
});

test('a storage’s menu holds edit, and remove for one without a title that is not the first', async () => {
  const c = await open(servers.storages.answer);
  for (const name of ['media', 'fast']) {
    await c.click(menuOf(c, name));
    assert.deepEqual(c.all('[role="menuitem"]').map((i) => c.text(i)), ['edit'], name);
    await c.press('Escape');
  }
  await c.close();
  const d = await open(servers.storagesbare.answer);
  await d.click(menuOf(d, 'fast'));
  assert.deepEqual(d.all('[role="menuitem"]').map((i) => d.text(i)), ['edit', 'remove']);
  await d.press('Escape');
  await d.click(menuOf(d, 'media'));
  assert.deepEqual(d.all('[role="menuitem"]').map((i) => d.text(i)), ['edit']);
  await d.close();
});

test('add storage is offered only while a mounted volume is no storage', async () => {
  const c = await open(servers.storagesfull.answer);
  assert.ok(!c.button('add storage'));
  await c.close();
});

test('read again when the window comes back, every 30 seconds while in sight and on the catalog’s stream', async () => {
  const read = counting(servers.storages.answer, LIST);
  const c = await open(read.answer);
  let state: 'visible' | 'hidden' = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  const reads = () => c.requests(LIST).length;
  let was = reads();
  document.dispatchEvent(new window.Event('visibilitychange'));
  // answered, not only asked: the clock starts no read while one is out
  await c.until(() => reads() === was + 1 && read.seen.answers === reads(), 'back to the front');
  await c.press('Shift');
  was = reads();
  mock.timers.tick(29_999);
  await c.note({ type: 'x', itemId: 'm001' });
  assert.equal(reads(), was);
  mock.timers.tick(1);
  await c.until(() => reads() === was + 1, 'after 30 seconds');
  state = 'hidden';
  was = reads();
  mock.timers.tick(30_000);
  // a key that does nothing, for the page's turn: a read would have gone out
  await c.press('Shift');
  assert.equal(reads(), was, 'out of sight');
  state = 'visible';
  // the stream's note is read once the burst is over
  await c.until(() => reads() > was, 'the note');
  await c.close();
});

test('the storages that can’t be read: the failed state with try again, and a warning over rows that stay', async () => {
  const c = await openConsole(PATH, servers.storagesdown.answer);
  await c.until(() => /couldn’t load the storages/.test(c.text()), 'the failed state');
  assert.ok(c.button('try again'));
  await c.close();
  let down = false;
  const d = await open(async (a) => (LIST.test(a.query) && down ? { status: 502 } : servers.storages.answer(a)));
  down = true;
  mock.timers.tick(30_000);
  await d.until(() => /couldn’t refresh the storages/.test(d.text()), 'the warning');
  assert.equal(rows(d).length, 2, 'the rows stay');
  await d.close();
});

// ---- the dialogs, by keyboard alone

test('add storage: the mounted volumes that are none, sent, toasted, and the row is there', async () => {
  const c = await open(own.add.answer);
  await addDialog(c);
  const select = c.field('volume', c.dialog()!);
  assert.deepEqual(c.all('option', select as unknown as Element).map((o) => c.text(o)), ['archive']);
  await c.click(inDialog(c, 'add storage'));
  await c.until(() => !c.dialog(), 'closed');
  assert.deepEqual(c.requests(SEND).map((a) => a.variables), [{ volume: 'archive' }]);
  await c.until(() => rows(c).length === 3, 'the row');
  await c.until(() => /Storage added/.test(toasts(c)), 'the toast');
  assert.ok(!c.button('add storage'), 'no volume left');
  await c.close();
});

test('edit: new titles is closed where it is ticked; a save sends what changed alone and says Storage saved', async () => {
  const c = await open(own.edit.answer);
  await menu(c, 'fast', 'edit');
  assert.equal(boxOf(c).checked, true);
  assert.equal(boxOf(c).disabled, true);
  await c.click(inDialog(c, 'cancel'));
  await menu(c, 'media', 'edit');
  assert.equal(boxOf(c).checked, false);
  assert.equal(boxOf(c).disabled, false);
  const when = c.field('when full', c.dialog()!);
  assert.deepEqual(c.all('option', when as unknown as Element).map((o) => c.text(o)), ['wait', 'fast']);
  const free = c.field('leaves free', c.dialog()!);
  assert.equal(free.value, '1');
  await c.click(boxOf(c));
  await c.type(free, '3');
  await c.type(when, 'fast');
  await c.click(inDialog(c, 'save changes'));
  await c.until(() => !c.dialog(), 'closed');
  assert.deepEqual(c.requests(SEND).map((a) => a.variables), [{ name: 'media', newTitles: true, leaveFree: 3, whenFull: 'fast' }]);
  await c.until(() => /Storage saved/.test(toasts(c)), 'the toast');
  await c.until(() => cells(c, 0)[2] === 'yes' && cells(c, 1)[2] === 'no' && cells(c, 0)[6] === '3 %', 'the rows');
  await c.close();
});

test('edit: nothing changed sends nothing; Enter in leaves free saves; a number that is none is said at the field', async () => {
  const c = await open(servers.storages.answer);
  await menu(c, 'fast', 'edit');
  await c.click(inDialog(c, 'save changes'));
  await c.until(() => !c.dialog(), 'closed');
  assert.equal(c.requests(SEND).length, 0);
  await c.until(() => /no changes/.test(toasts(c)), 'the toast');
  await menu(c, 'fast', 'edit');
  const free = c.field('leaves free', c.dialog()!);
  await c.type(free, '');
  free.focus();
  await c.press('Enter');
  await c.until(() => /a whole number from 1 to 50/.test(c.text(c.dialog())), 'the field’s error');
  assert.equal(c.requests(SEND).length, 0);
  await c.close();
});

test('edit: Enter in leaves free sends', async () => {
  const c = await open(servers.storages.answer);
  await menu(c, 'fast', 'edit');
  const free = c.field('leaves free', c.dialog()!);
  await c.type(free, '6');
  free.focus();
  await c.press('Enter');
  await c.until(() => c.requests(SEND).length === 1, 'sent');
  assert.deepEqual(c.requests(SEND)[0].variables, { name: 'fast', leaveFree: 6 });
  await c.close();
});

test('each dialog takes the focus, has its name and closes on Escape, and nothing is sent', async () => {
  const opening = [
    ['edit', servers.storagesbare, (c: Console) => menu(c, 'fast', 'edit')],
    ['remove storage', servers.storagesbare, (c: Console) => menu(c, 'fast', 'remove')],
    ['add storage', servers.storages, addDialog],
  ] as const;
  for (const [title, server, how] of opening) {
    const c = await open(server.answer);
    await how(c);
    assert.equal(c.text(c.find('.nc-modal__title', c.dialog()!)), title);
    assert.ok(c.dialog()!.contains(document.activeElement), `the focus is in ${title}`);
    await c.press('Escape');
    await c.until(() => !c.dialog(), `${title} closed`);
    assert.equal(c.requests(SEND).length, 0);
    await c.close();
  }
});

test('remove asks first: cancel sends nothing, remove sends the name, says Storage removed and the row goes', async () => {
  const c = await open(own.remove.answer);
  await menu(c, 'fast', 'remove');
  assert.match(c.text(c.dialog()), /namefast/);
  await c.click(inDialog(c, 'cancel'));
  assert.ok(!c.dialog());
  assert.equal(c.requests(SEND).length, 0);
  await menu(c, 'fast', 'remove');
  await c.click(inDialog(c, 'remove'));
  await c.until(() => !c.dialog(), 'closed');
  assert.deepEqual(c.requests(SEND).map((a) => a.variables), [{ name: 'fast' }]);
  await c.until(() => /Storage removed/.test(toasts(c)), 'the toast');
  await c.until(() => rows(c).length === 1, 'the row is gone');
  await c.close();
});

// ---- refusals

const REFUSALS: [code: string, message: string][] = [
  ['VOLUME_UNKNOWN', 'No volume with this name is mounted.'],
  ['STORAGE_IN_USE', 'The volume holds a library’s folder or files of titles.'],
  ['STORAGE_MARKED', 'The volume is a storage of another platform.'],
  ['STORAGE_UNFIT', 'The volume can’t be a storage: it can’t be written to.'],
  ['STORAGE_AWAY', 'The storage “fast” is away. Nothing was changed.'],
  ['STORAGE_HOLDS_TITLES', '46 titles lie on this storage.'],
  ['NOT_FOUND', 'unknown storage: fast'],
  ['UNAVAILABLE', 'The catalog’s storages can’t be changed until its database is updated.'],
  ['LAYOUT_LEGACY', 'Storages need the library layout v2.'],
];

// the dialog asked stands, its banner holds the server's sentence under
// details, and the list is read again
async function refused(c: Console, send: string, said: string, message: string) {
  const reads = c.requests(LIST).length;
  await c.click(inDialog(c, send));
  await c.until(() => c.dialog() && c.text(c.dialog()).includes(said), 'the refusal in the dialog');
  const banner = c.find('.nc-strip', c.dialog()!)!;
  assert.ok(c.text(banner).includes(said));
  // the server's sentence stands under details
  const details = c.button(/details/, banner);
  if (details) await c.click(details);
  assert.ok(c.text(banner).includes(message), c.text(banner));
  assert.doesNotMatch(c.text(banner), /server problem/);
  await c.until(() => c.requests(LIST).length > reads, 'read again');
}

for (const [code, message] of REFUSALS) {
  test(`${code}: the server’s sentence in the dialog that asked, with what was typed kept`, async () => {
    const c = await open(refusing(servers.storages, code, message));
    await addDialog(c);
    await refused(c, 'add storage', 'couldn’t add the storage', message);
    assert.equal(c.field('volume', c.dialog()!).value, 'archive');
    await c.click(inDialog(c, 'cancel'));

    await menu(c, 'media', 'edit');
    await c.click(boxOf(c));
    await c.type(c.field('leaves free', c.dialog()!), '7');
    await c.type(c.field('when full', c.dialog()!), 'fast');
    await refused(c, 'save changes', 'couldn’t save the storage', message);
    assert.equal(boxOf(c).checked, true);
    assert.equal(c.field('leaves free', c.dialog()!).value, '7');
    assert.equal(c.field('when full', c.dialog()!).value, 'fast');
    await c.click(inDialog(c, 'cancel'));
    await c.close();

    const d = await open(refusing(servers.storagesbare, code, message));
    await menu(d, 'fast', 'remove');
    await refused(d, 'remove', 'couldn’t remove the storage', message);
    await d.close();
  });
}

test('a send that gets no answer says the server is not reachable, the dialog and what was typed kept', async () => {
  const c = await open(async (a) => {
    if (!SEND.test(a.query)) return servers.storages.answer(a);
    throw new TypeError('failed to fetch');
  });
  await menu(c, 'media', 'edit');
  await c.type(c.field('leaves free', c.dialog()!), '9');
  await c.click(inDialog(c, 'save changes'));
  await c.until(() => /couldn’t save the storage/.test(c.text(c.dialog())), 'the failure');
  assert.equal(c.field('leaves free', c.dialog()!).value, '9');
  await c.close();
});

// ---- what changes while the view is open, and what hangs

const VOLUMES = /query StorageVolumes\b/;
const never = () => new Promise<Answered>(() => {});
const mounted = (...names: string[]): Answered => ({ data: { folderChoices: { folders: names.map((volume) => ({ volume })) } } });
const back = () => document.dispatchEvent(new window.Event('visibilitychange'));
type Listed = { name: string } & Record<string, unknown>;
// the stand-in, its list as another admin's change would show it
const listing = (server: Server, change: (storages: Listed[]) => Listed[]) => async (a: Asked): Promise<Answered> => {
  const answered = await server.answer(a);
  if (!LIST.test(a.query)) return answered;
  return { ...answered, data: { storages: change((answered.data as { storages: Listed[] }).storages) } };
};
// The limit of a read is a timeout of 30 s: a test of it holds those and runs
// them when it says so; every other timeout is node's own. steady's own test
// holds the 30 s to the millisecond.
function limits(t: TestContext) {
  const real = globalThis.setTimeout;
  let held: (() => void)[] = [];
  globalThis.setTimeout = ((run: () => void, ms?: number, ...args: unknown[]) => {
    if (ms !== READ_LIMIT_MS) return real(run, ms, ...args);
    held.push(run);
    return real(() => {}, 0);
  }) as typeof setTimeout;
  t.after(() => void (globalThis.setTimeout = real));
  return () => held.splice(0).forEach((run) => run());
}

test('the page stays where a storage’s volume is no longer mounted, and asks no volumes to say so', async () => {
  const c = await openConsole('/katalog-manage/settings', (a) => (VOLUMES.test(a.query) ? never() : servers.storagesunmounted.answer(a)));
  await c.until(() => nav(c).includes('storages'), 'storages in the navigation');
  assert.equal(c.requests(VOLUMES).length, 0);
  await c.close();
  const d = await open(servers.storagesunmounted.answer);
  assert.equal(rows(d).length, 2);
  assert.ok(!d.button('add storage'));
  await d.close();
});

test('the table does not wait for the volumes; without them there is no add storage', async () => {
  const c = await open((a) => (VOLUMES.test(a.query) ? never() : servers.storages.answer(a)));
  assert.equal(rows(c).length, 2);
  assert.ok(!c.button('add storage'));
  // and none is asked for while one is out, though the storages are read on
  const lists = c.requests(LIST).length;
  mock.timers.tick(30_000);
  await c.until(() => c.requests(LIST).length === lists + 1, 'the storages again');
  assert.equal(c.requests(VOLUMES).length, 1);
  await c.close();
});

test('no read begins while one is out, and a slow answer is shown', async () => {
  let release: (() => void) | null = null;
  const c = await openConsole(PATH, async (a) => {
    if (LIST.test(a.query)) await new Promise<void>((r) => (release = r));
    return servers.storages.answer(a);
  });
  await c.until(() => release, 'the first read');
  mock.timers.tick(30_000);
  mock.timers.tick(30_000);
  back();
  await c.note({ type: 'x' });
  assert.equal(c.requests(LIST).length, 1);
  release!();
  await c.until(() => c.find(TABLE) && rows(c).length === 2, 'the slow answer');
  // what was asked for meanwhile is read once, after it
  await c.until(() => c.requests(LIST).length === 2, 'the read that was owed');
  await c.close();
});

test('30 s without an answer is a failed read with try again; the last table stays', async (t) => {
  const thirtySeconds = limits(t);
  let hangs = true;
  const c = await openConsole(PATH, (a) => (LIST.test(a.query) && hangs ? never() : servers.storages.answer(a)));
  await c.until(() => c.requests(LIST).length, 'asked');
  await c.press('Shift');
  assert.doesNotMatch(c.text(), /couldn’t/);
  thirtySeconds();
  await c.until(() => /couldn’t load the storages/.test(c.text()), 'the failed state');
  hangs = false;
  await c.click(c.button('try again'));
  await c.until(() => c.find(TABLE) && rows(c).length === 2, 'the storages');
  hangs = true;
  const lists = c.requests(LIST).length;
  mock.timers.tick(30_000);
  await c.until(() => c.requests(LIST).length === lists + 1, 'read again');
  thirtySeconds();
  await c.until(() => /couldn’t refresh the storages/.test(c.text()), 'the warning');
  assert.equal(rows(c).length, 2, 'the rows stay');
  // the next read by the clock leaves the warning and its try again standing
  mock.timers.tick(30_000);
  await c.until(() => c.requests(LIST).length === lists + 2, 'read once more');
  assert.match(c.text(), /couldn’t refresh the storages/);
  assert.ok(c.button('try again'));
  await c.close();
});

test('volumes that have no answer in 30 s are a failed read too: no add storage, try again', async (t) => {
  const thirtySeconds = limits(t);
  let hangs = false;
  const c = await open((a) => (VOLUMES.test(a.query) && hangs ? never() : servers.storages.answer(a)));
  await c.until(() => c.button('add storage'), 'add storage');
  hangs = true;
  const asked = c.requests(VOLUMES).length;
  back();
  await c.until(() => c.requests(VOLUMES).length === asked + 1, 'asked again');
  thirtySeconds();
  await c.until(() => /couldn’t refresh the storages/.test(c.text()), 'the warning');
  assert.ok(!c.button('add storage'));
  assert.equal(rows(c).length, 2);
  hangs = false;
  await c.click(c.button('try again'));
  await c.until(() => c.button('add storage') && !/couldn’t/.test(c.text()), 'add storage again');
  await c.close();
});

test('what the page is decided from has 30 s to answer too', async (t) => {
  const thirtySeconds = limits(t);
  for (const [state, what] of [['storages', PROBE], ['storagesone', VOLUMES]] as const) {
    let hangs = true;
    const c = await openConsole(PATH, (a) => (what.test(a.query) && hangs ? never() : servers[state].answer(a)));
    await c.until(() => c.requests(what).length, 'asked');
    thirtySeconds();
    await c.until(() => /couldn’t load the storages/.test(c.text()), `the failed state (${state})`);
    hangs = false;
    await c.click(c.button('try again'));
    await c.until(() => c.find(TABLE) && rows(c).length, 'the storages');
    await c.close();
  }
});

test('leaves free takes a whole number from 1 to 50 as typed; anything else is said at the field and not sent', async () => {
  const c = await open(servers.storages.answer);
  await menu(c, 'fast', 'edit');
  const free = c.field('leaves free', c.dialog()!);
  // a number field reads 2,5 as 25
  assert.notEqual(free.getAttribute('type'), 'number');
  assert.equal(free.getAttribute('inputmode'), 'numeric');
  // the message is true of each: 60 and 0 are whole numbers
  for (const typed of ['2,5', '60', '0', '', '1,0', '7.0', '+7', '1 0', '51', '-5']) {
    await c.type(free, typed);
    assert.equal(free.value, typed);
    await c.click(inDialog(c, 'save changes'));
    assert.match(c.text(c.dialog()), /a whole number from 1 to 50/, typed);
    assert.doesNotMatch(c.text(c.dialog()), /not a whole number/, typed);
  }
  assert.equal(c.requests(SEND).length, 0);
  await c.close();
});

test('edit compares what is typed with the storage as the dialog opened, not as it is now', async () => {
  let changedMeanwhile = false;
  const c = await open(listing(servers.storages, (all) => (changedMeanwhile ? all.map((s) => (s.name === 'fast' ? { ...s, leaveFree: 9 } : s)) : all)));
  await menu(c, 'fast', 'edit');
  changedMeanwhile = true;
  back();
  await c.until(() => cells(c, 1)[6] === '9 %', 'the other change');
  await c.click(inDialog(c, 'save changes'));
  await c.until(() => !c.dialog(), 'closed');
  assert.equal(c.requests(SEND).length, 0);
  await c.close();
});

test('when full: a storage that goes meanwhile leaves wait chosen, and wait is what is sent', async () => {
  for (const before of ['wait', 'fast']) {
    let gone = false;
    const c = await open(async (a) => {
      if (SEND.test(a.query)) return { data: { updateStorage: { name: 'media' } } };
      return listing(servers.storages, (all) => all.map((s) => (s.name === 'media' ? { ...s, newTitles: true, whenFull: before } : s)).filter((s) => !gone || s.name !== 'fast'))(a);
    });
    await menu(c, 'media', 'edit');
    const when = c.field('when full', c.dialog()!);
    await c.type(when, 'fast');
    gone = true;
    back();
    await c.until(() => rows(c).length === 1 && when.value === 'wait', 'wait again');
    // and it does not come back by itself
    gone = false;
    back();
    await c.until(() => rows(c).length === 2, 'the storage is back');
    assert.equal(when.value, 'wait');
    await c.type(c.field('leaves free', c.dialog()!), '3');
    await c.click(inDialog(c, 'save changes'));
    await c.until(() => !c.dialog(), 'closed');
    assert.deepEqual(c.requests(SEND).map((a) => a.variables), [{ name: 'media', leaveFree: 3, ...(before === 'fast' ? { whenFull: 'wait' } : {}) }], before);
    await c.close();
  }
});

test('add storage: a chosen volume that is gone leaves none chosen and the button closed', async () => {
  let names = ['media', 'fast', 'archive', 'scratch'];
  const c = await open(async (a) => (VOLUMES.test(a.query) ? mounted(...names) : servers.storages.answer(a)));
  await c.until(() => c.button('add storage'), 'add storage');
  await addDialog(c);
  const volume = c.field('volume', c.dialog()!);
  assert.equal(volume.value, 'archive', 'the first one as the dialog opens');
  await c.type(volume, 'scratch');
  names = ['media', 'fast', 'archive'];
  back();
  await c.until(() => volume.value === '', 'nothing chosen');
  assert.equal(inDialog(c, 'add storage').disabled, true);
  await c.click(inDialog(c, 'add storage'));
  assert.equal(c.requests(SEND).length, 0);
  // the admin chooses
  await c.type(volume, 'archive');
  assert.equal(inDialog(c, 'add storage').disabled, false);
  await c.close();
});

const focused = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim();

test('after the last free volume was added the focus is on the new row’s menu', async () => {
  const c = await open(own.focus.answer);
  await c.until(() => c.button('add storage'), 'add storage');
  c.button('add storage')!.focus();
  await addDialog(c);
  await c.click(inDialog(c, 'add storage'));
  await c.until(() => !c.dialog() && rows(c).length === 3 && !c.button('add storage'), 'added');
  await c.until(() => focused() === 'actions for archive', 'the focus');
  await c.close();
});

test('while a volume is left the focus goes back to add storage', async () => {
  const c = await open(async (a) => (VOLUMES.test(a.query) ? mounted('media', 'fast', 'archive', 'scratch') : own.stays.answer(a)));
  await c.until(() => c.button('add storage'), 'add storage');
  c.button('add storage')!.focus();
  await addDialog(c);
  await c.click(inDialog(c, 'add storage'));
  await c.until(() => !c.dialog() && rows(c).length === 3, 'added');
  await c.note({ type: 'x' });
  assert.equal(focused(), 'add storage');
  await c.close();
});

test('a dialog opened again does not show the last refusal', async () => {
  const c = await open(refusing(servers.storagesbare, 'STORAGE_AWAY', 'The storage is away.'));
  for (const [name, send, said] of [['edit', 'save changes', 'save'], ['remove', 'remove', 'remove']] as const) {
    await menu(c, 'fast', name);
    if (name === 'edit') await c.type(c.field('leaves free', c.dialog()!), '7');
    await c.click(inDialog(c, send));
    await c.until(() => c.text(c.dialog()).includes(`couldn’t ${said} the storage`), 'refused');
    await c.click(inDialog(c, 'cancel'));
    await menu(c, 'fast', name);
    assert.doesNotMatch(c.text(c.dialog()), /couldn’t/, name);
    await c.click(inDialog(c, 'cancel'));
  }
  await c.close();
  const d = await open(refusing(servers.storages, 'STORAGE_UNFIT', 'It can’t be written to.'));
  await d.until(() => d.button('add storage'), 'add storage');
  await addDialog(d);
  await d.click(inDialog(d, 'add storage'));
  await d.until(() => d.text(d.dialog()).includes('couldn’t add the storage'), 'refused');
  await d.click(inDialog(d, 'cancel'));
  await addDialog(d);
  assert.doesNotMatch(d.text(d.dialog()), /couldn’t/);
  await d.close();
});

test('Enter held, composing or with a modifier saves nothing; while a save is out the fields are closed', async () => {
  const c = await open((a) => (SEND.test(a.query) ? never() : servers.storages.answer(a)));
  await menu(c, 'media', 'edit');
  const free = c.field('leaves free', c.dialog()!);
  await c.type(free, '7');
  for (const held of [{ ctrlKey: true }, { shiftKey: true }, { metaKey: true }, { repeat: true }, { isComposing: true }]) {
    free.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...held }));
    await c.note({ type: 'x' });
    assert.equal(c.requests(SEND).length, 0, JSON.stringify(held));
  }
  free.focus();
  await c.press('Enter');
  await c.until(() => c.requests(SEND).length === 1, 'sent');
  assert.equal(free.disabled, true);
  assert.equal(boxOf(c).disabled, true);
  assert.equal(c.field('when full', c.dialog()!).disabled, true);
  await c.close();
});

test('a catalog that is busy or not reachable is no refusal: its cause is said as everywhere', async () => {
  const cases = [
    ['CATALOG_BUSY', /catalog busy/],
    ['CATALOG_FAILED', /catalog failed/],
    [null, /couldn’t save the storage.*server not reachable/],
  ] as const;
  for (const [code, said] of cases) {
    const c = await open(async (a) => {
      if (!SEND.test(a.query)) return servers.storages.answer(a);
      if (!code) throw new TypeError('failed to fetch');
      return { errors: [{ message: 'the catalog is busy', path: ['updateStorage'], extensions: { code } }] };
    });
    await menu(c, 'fast', 'edit');
    await c.type(c.field('leaves free', c.dialog()!), '7');
    await c.click(inDialog(c, 'save changes'));
    const banner = await c.until(() => c.find('.nc-strip', c.dialog()!), 'the failure');
    const details = c.button(/details/, banner);
    if (details) await c.click(details);
    assert.match(c.text(banner), said, String(code));
    await c.close();
  }
});

// ---- a title

const detailsOf = (c: Console) => c.text(c.find('[aria-label="overview"]'));

test('a title’s tab details has storage while there is more than one', async () => {
  const c = await openConsole('/katalog/item/m001', servers.storages.answer);
  await c.until(() => /storagefast/.test(detailsOf(c)), 'the storage');
  await c.close();
});

test('with one storage, or an older katalog-manager, a title’s page has no storage and says no error', async () => {
  for (const state of ['', 'storagesone', 'old']) {
    const asked = counting(servers[state].answer, /query ItemStorage\b/);
    const c = await openConsole('/katalog/item/m001', asked.answer);
    await c.until(() => asked.seen.answers && c.find('[aria-label="overview"]'), `the title and its storage’s answer (${state})`);
    // the answer is in: give the page its turn to draw it
    await c.note({ type: 'x' });
    assert.ok(c.find('[aria-label="overview"]'), state);
    assert.doesNotMatch(detailsOf(c), /storage/, state);
    assert.doesNotMatch(c.text(), /couldn’t/, state);
    await c.close();
  }
});

for (const [state, said] of [['waitsroom', 'room'], ['waitsaway', 'storage'], ['waitsmount', 'fast: not mounted']] as const) {
  test(`a title that waits (${state}) says waits for ${said}, at the head and at the step`, async () => {
    const c = await openConsole('/katalog/item/m001', servers[state].answer);
    await c.until(() => c.find('.kat__obj-meta [aria-label="waiting"]'), 'the wait');
    assert.equal(c.text(c.find('.kat__obj-meta [aria-label="waiting"]')), `waits for${said}`);
    assert.doesNotMatch(c.text(), /waits_for|no-room|storage-away|not-mounted/);
    await c.close();
    const d = await openConsole('/katalog/item/m001?tab=steps', servers[state].answer);
    await d.until(() => d.text(d.find('ul[aria-label="steps"]')).includes(`waits for${said}`), 'at its step');
    assert.doesNotMatch(d.text(), /waits_for|no-room|storage-away|not-mounted/);
    await d.close();
  });
}
