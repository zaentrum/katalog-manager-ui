import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// What removals left behind, and the question before removing one, driven
// against the harness's stand-in. A removal stays in the stand-in's memory,
// so a test that removes has its own. Every stand-in starts before the first
// console opens, which puts its own fetch in node's place.

type Server = Awaited<ReturnType<typeof standIn>>;
let server: Server;
let removing: Server;
let changing: Server;
const others: Record<string, Server> = {};
before(async () => {
  [server, removing, changing] = [await standIn(), await standIn(), await standIn()];
  for (const state of ['old', 'noplaces', 'noleftovers', 'onlyunread', 'unread', 'manyleftovers']) others[state] = await standIn(state);
});
after(() => [server, removing, changing, ...Object.values(others)].forEach((s) => s.stop()));

const PATH = '/katalog-manage/leftovers';
const LIST = /query Leftovers\b/;
const SEND = /mutation RemoveLeftovers\b/;
const rows = (c: Console) => c.all('table[aria-label="leftovers"] tbody tr[data-nc-item]');
// without the leading column, the design system's toggle of a row's details
const cells = (c: Console, row: number) => Array.from(rows(c)[row].children).slice(1).map((td) => c.text(td as Element));
const going = (c: Console) => c.all('table[aria-label="what goes"] tbody tr').map((tr) => Array.from(tr.children).map((td) => c.text(td as Element)));
const menu = (c: Console, path: string) => c.button(`actions for ${path}`);
const remove = (c: Console) => c.button('remove', c.dialog()!) as HTMLButtonElement;

async function open(answer: (a: Asked) => Answered | Promise<Answered> = (a) => server.answer(a)) {
  const c = await openConsole(PATH, answer);
  await c.until(() => c.find('table[aria-label="leftovers"]') && c.requests(LIST).length, 'the list');
  await c.until(() => rows(c).length, 'the rows');
  return c;
}
async function ask(c: Console, path = 'media:/packages/_inbox/g1') {
  await c.click(menu(c, path));
  await c.click(c.button('remove'));
  await c.until(() => c.dialog() && going(c).length, 'the question');
}
// the stand-in with the mutation's mode, as the page's cookie would name it
const failing = (mode: string) => async (a: Asked) => {
  if (!SEND.test(a.query)) return server.answer(a);
  const code = mode === 'stands' ? 'TITLE_STANDS' : 'ITEM_BUSY';
  return { errors: [{ message: `nothing was removed: ${mode}`, path: ['removeLeftovers'], extensions: { code } }] };
};

test('K_C39 the list has title, removed on, kind, storage, folder, size and state, every folder the API gives', async () => {
  const c = await open();
  assert.deepEqual(c.all('table[aria-label="leftovers"] thead th').map((th) => c.text(th)).filter(Boolean), ['details', 'title', 'removed on', 'kind', 'storage', 'folder', 'size', 'state']);
  const api = (await server.answer({ query: 'leftovers(first: 200)', variables: { first: 200 } })).data as { leftovers: { rows: { storage: string | null; storagePath: string }[] } };
  assert.deepEqual(rows(c).map((_, i) => [cells(c, i)[3], cells(c, i)[4]]), api.leftovers.rows.map((r) => [r.storage ?? '—', r.storagePath]));
  assert.deepEqual([cells(c, 0)[3], cells(c, 3)[3], cells(c, 9)[3], cells(c, 9)[4]], ['media', 'archive', '—', '/mnt/old/other/9f/9f1c2a7e-0000-4000-8000-000000000001']);
  assert.doesNotMatch(c.text(), /\/var\/lib/);
  assert.deepEqual(rows(c).map((_, i) => cells(c, i)[6]),
    // a warning's tone is read out before its word: the design system's Status
    ['removable', 'removable', 'kept by the removal', 'can be taken in again', 'warning: unreadable', 'being written', 'in use', 'warning: original', 'warning: link', 'unknown']);
  assert.ok(rows(c)[0].querySelector('time'), 'removed on is the date cell');
  assert.deepEqual([cells(c, 0)[0], cells(c, 0)[2], cells(c, 4)[5], cells(c, 9)[0]], ['The Glass Orchard', 'handoff', '—', '—']);
  await c.close();
});

test('only a removable folder has a remove', async () => {
  const c = await open();
  const withMenu = rows(c).map((tr) => !!tr.querySelector('button[aria-label^="actions for"]'));
  assert.deepEqual(withMenu, [true, true, false, false, false, false, false, false, false, false]);
  await c.close();
});

test('the question shows every removable folder of the title with its size, and what stays; nothing is sent until remove', async () => {
  const c = await open();
  await ask(c);
  assert.deepEqual(going(c), [['media', 'packages/_inbox/g1', '4.2 GB'], ['media', 'packages/movies/g1/g1', '2.1 GB']]);
  assert.match(c.text(c.find('table[aria-label="what stays"]')), /medialibrary\/movies\/g1\/g1kept by the removal/);
  assert.equal(c.requests(SEND).length, 0);
  await c.click(c.button('cancel', c.dialog()!));
  assert.ok(!c.dialog());
  assert.equal(c.requests(SEND).length, 0);
  await c.close();
});

test('remove sends the title, says removed and reads the list again', async () => {
  const c = await open(removing.answer);
  await ask(c);
  const reads = c.requests(LIST).length;
  await c.click(remove(c));
  await c.until(() => !c.dialog(), 'closed');
  assert.deepEqual(c.requests(SEND).map((a) => a.variables), [{ id: 'g1' }]);
  await c.until(() => c.requests(LIST).length > reads && rows(c).length === 8, 'read again');
  await c.until(() => /removed/.test(c.text(c.find('.nc-toast'))), 'the toast');
  await c.close();
});

test('folders that changed since the question: nothing is sent, the new ones are shown', async () => {
  let more = false;
  const c = await open(async (a) => {
    const res = await changing.answer(a);
    if (more && /query LeftoversOf\b/.test(a.query)) {
      const page = (res.data as { leftovers: { rows: { path: string; sizeBytes: number }[] } }).leftovers;
      page.rows[0].sizeBytes += 1_000_000_000;
    }
    return res;
  });
  await ask(c);
  more = true;
  await c.click(remove(c));
  await c.until(() => /folders changed/.test(c.text(c.dialog())), 'said');
  assert.equal(c.requests(SEND).length, 0);
  assert.equal(going(c)[0][2], '5.2 GB');
  await c.click(remove(c));
  await c.until(() => c.requests(SEND).length === 1, 'the new question, confirmed');
  await c.close();
});

for (const mode of ['stands', 'busy']) {
  test(`a refusal (${mode}) is shown with the server’s words and the list read again`, async () => {
    const c = await open(failing(mode));
    await ask(c);
    const reads = c.requests(LIST).length;
    await c.click(remove(c));
    await c.until(() => /couldn’t remove the leftovers/.test(c.text(c.dialog())), 'the banner');
    await c.click(c.button(/details/i, c.dialog()!));
    assert.match(c.text(c.dialog()), new RegExp(`nothing was removed: ${mode}`));
    await c.until(() => c.requests(LIST).length > reads, 'read again');
    assert.doesNotMatch(c.text(), /TITLE_STANDS|ITEM_BUSY/);
    await c.close();
  });
}

test('a removal that kept a folder and could not read one is not reported as done', async () => {
  const c = await open(async (a) => {
    if (!SEND.test(a.query)) return server.answer(a);
    return { data: { removeLeftovers: { removed: 1, bytes: 4_200_000_000, kept: [{ path: '/var/lib/katalog/packages/movies/g1/g1', storage: 'media', storagePath: 'packages/movies/g1/g1', state: 'WRITTEN', detail: null }], unread: ['/var/lib/katalog/packages/music'], unreadFolders: ['media:/packages/music'] } } };
  });
  await ask(c);
  await c.click(remove(c));
  await c.until(() => !c.dialog() && /partly removed/.test(c.text()), 'the warning');
  await c.click(c.button(/details/i));
  assert.match(c.text(), /keptmedia:\/packages\/movies\/g1\/g1statebeing writtennot readmedia:\/packages\/music/);
  assert.ok(!c.find('.nc-toast'));
  await c.close();
});

test('folders that could not be read are named below the list as not read', async () => {
  const c = await open(others.unread.answer);
  assert.equal(c.text(c.find('[aria-label="not read"]')), 'not readmedia:/packages/musicnot readarchive:/packages/movies/q9');
  await c.close();
});

test('nothing listed and folders not read is not an empty list', async () => {
  const c = await openConsole(PATH, others.onlyunread.answer);
  await c.until(() => c.find('[aria-label="not read"]'), 'not read');
  assert.doesNotMatch(c.text(), /no leftovers/);
  assert.ok(!c.find('table[aria-label="leftovers"]'));
  await c.close();
});

test('an empty list has its empty state', async () => {
  const c = await openConsole(PATH, others.noleftovers.answer);
  await c.until(() => /no leftovers/.test(c.text()), 'the empty state');
  assert.ok(!c.find('[aria-label="not read"]'));
  await c.close();
});

test('50 rows and show 50 more by offset; an event of the catalog reads nothing', async () => {
  const c = await open(others.manyleftovers.answer);
  await c.until(() => rows(c).length === 50, 'a page');
  assert.equal(c.text(c.find('.kat__more span')), '50 of 120');
  await c.click(c.button('show 50 more'));
  await c.until(() => rows(c).length === 100, 'the next page');
  assert.equal(c.requests(LIST).at(-1)!.variables.offset, 50);
  const reads = c.requests(LIST).length;
  await c.note({ type: 'catalog.updated' });
  await new Promise((r) => setTimeout(r, 1400));
  assert.equal(c.requests(LIST).length, reads);
  await c.close();
});

test('K_C39 a katalog-manager that does not say a file’s storage: the media volume’s folders are read off the path, any other stands whole, and a removal is sent', async () => {
  const c = await open(others.noplaces.answer);
  assert.deepEqual([0, 3, 9].map((i) => [cells(c, i)[3], cells(c, i)[4]]), [
    ['media', 'packages/_inbox/g1'],
    ['—', '/var/lib/katalog-volumes/archive/packages/shows/h2/h2'],
    ['—', '/mnt/old/other/9f/9f1c2a7e-0000-4000-8000-000000000001'],
  ]);
  await ask(c);
  await c.click(remove(c));
  await c.until(() => !c.dialog() && /removed/.test(c.text(c.find('.nc-toast'))), 'removed');
  await c.close();
});

test('an older katalog-manager: the view says it could not load, the server too old', async () => {
  const c = await openConsole(PATH, others.old.answer);
  await c.until(() => /couldn’t load the leftovers/.test(c.text()), 'said');
  assert.match(c.text(), /server too old/);
  await c.close();
});
