import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// A title's files as its page names them (K.C39), driven against the harness's
// stand-in: kind, storage and the path within it.

type Server = Awaited<ReturnType<typeof standIn>>;
let server: Server;
let older: Server;
before(async () => {
  [server, older] = await Promise.all([standIn(), standIn('noplaces')]);
});
after(() => [server, older].forEach((s) => s.stop()));

const PATH = '/katalog/item/m001';
const heads = (c: Console) => c.all('table[aria-label="assets"] thead th').map((th) => c.text(th)).filter(Boolean);
const files = (c: Console) => c.all('table[aria-label="assets"] tbody tr').map((tr) => Array.from(tr.children).slice(0, 3).map((td) => c.text(td as Element)));

const tab = (c: Console, name: string) => c.all('[role="tab"]').find((t) => c.text(t).startsWith(name));

async function open(answer: (a: Asked) => Answered | Promise<Answered>, name = 'assets') {
  const c = await openConsole(PATH, answer);
  await c.until(() => tab(c, name), 'the title');
  await c.click(tab(c, name)!);
  await c.until(() => c.find(name === 'assets' ? 'table[aria-label="assets"]' : '[aria-label="diagnostics"]'), 'the tab');
  return c;
}

for (const [named, of] of [['the server’s own places', () => server], ['a katalog-manager without them', () => older]] as const) {
  test(`K_C39 a title’s files are kind, storage and the path within it: ${named}`, async () => {
    const c = await open(of().answer);
    assert.deepEqual(heads(c).slice(0, 3), ['kind', 'storage', 'path']);
    const shown = files(c);
    assert.deepEqual(shown.map((r) => [r[0], r[1]]), [['original', 'media'], ['package', 'media'], ['deleted original', 'media']]);
    // the library's layout: the original in its version's folder, the package's
    // record beside it, a deleted original's record under sources
    const folder = shown[0][2].slice(0, shown[0][2].indexOf('/versions/'));
    assert.match(folder, /^movies\/([0-9a-f]{2})\/\1[0-9a-f-]{34}$/);
    const version = shown[0][2].slice(0, -'/original.mkv'.length);
    assert.match(version, /\/versions\/[0-9a-f-]{36}$/);
    assert.deepEqual([shown[0][2], shown[1][2]], [`${version}/original.mkv`, `${version}/package.json`]);
    assert.match(shown[2][2].slice(folder.length), /^\/sources\/[0-9a-f-]{36}$/);
    // the page's head has the title's own badge "packaged": the files' table alone
    assert.doesNotMatch(c.text(c.find('table[aria-label="assets"]')), /\/var\/lib|primary|packaged/);
    await c.close();
  });
}

test('K_C39 the question before a title is removed writes its files as a storage and the path within it', async () => {
  const c = await openConsole(PATH, server.answer);
  await c.click(await c.until(() => c.button('delete'), 'the delete button'));
  await c.until(() => c.dialog() && c.find('.kat__tick-path', c.dialog()!), 'its files');
  const paths = c.all('.kat__tick-path', c.dialog()!).map((p) => c.text(p));
  assert.equal(paths.length, 2);
  for (const p of paths) assert.match(p, /^media:\/movies\/[0-9a-f]{2}\//);
  await c.close();
});

test('K_C39 the diagnostics name the source’s storage and the path within it', async () => {
  const c = await open(server.answer, 'diagnostics');
  const said = c.text(c.find('[aria-label="diagnostics"]'));
  assert.match(said, /source storagemediasource pathmovies\/[0-9a-f]{2}\/[0-9a-f-]{36}\/versions\/[0-9a-f-]{36}\/original\.mkv/);
  assert.doesNotMatch(said, /\/var\/lib/);
  await c.close();
});
