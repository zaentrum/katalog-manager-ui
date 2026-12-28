import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';
import { fileLanguage, filesChanged } from './contents.ts';

// A title's files as its page names them, driven against the harness's
// stand-in: kind, storage and the path within it (K.C39), and what is in each
// (K.C43).

type Server = Awaited<ReturnType<typeof standIn>>;
let server: Server;
let older: Server;
let many: Server;
let unrecorded: Server;
before(async () => {
  [server, older, many, unrecorded] = await Promise.all([standIn(), standIn('noplaces'), standIn('manytracks'), standIn('norecord')]);
});
after(() => [server, older, many, unrecorded].forEach((s) => s.stop()));

const PATH = '/katalog/item/m001';
const heads = (c: Console) => c.all('table[aria-label="assets"] thead th').map((th) => c.text(th)).filter(Boolean);
const files = (c: Console) => c.all('table[aria-label="assets"] tbody tr').map((tr) => Array.from(tr.children).slice(0, 3).map((td) => c.text(td as Element)));

const tab = (c: Console, name: string) => c.all('[role="tab"]').find((t) => c.text(t).startsWith(name));

type Box = number | ((at: Element) => number);

async function open(answer: (a: Asked) => Answered | Promise<Answered>, name = 'assets', box?: Box) {
  const c = await openConsole(PATH, answer, { box });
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
    // the library's layout: the original in its version's folder, the package
    // that folder (it has no file name), a deleted original's record under
    // sources
    const folder = shown[0][2].slice(0, shown[0][2].indexOf('/versions/'));
    assert.match(folder, /^movies\/([0-9a-f]{2})\/\1[0-9a-f-]{34}$/);
    const version = shown[0][2].slice(0, -'/original.mkv'.length);
    assert.match(version, /\/versions\/[0-9a-f-]{36}$/);
    assert.deepEqual([shown[0][2], shown[1][2]], [`${version}/original.mkv`, version]);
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

// the cells of a file's row by their column, the rows original, package and
// deleted original
const cells = (c: Console) => {
  const names = c.all('table[aria-label="assets"] thead th').map((th) => c.text(th)).filter(Boolean);
  return c.all('table[aria-label="assets"] tbody tr').map((tr) =>
    Object.fromEntries(Array.from(tr.children).map((td, i) => [names[i], td as Element])) as Record<string, Element>);
};
const lines = (c: Console, td: Element) => Array.from(td.querySelectorAll('.kat__tracks > span')).map((x) => c.text(x));

async function filled(answer: (a: Asked) => Answered | Promise<Answered>, box?: Box) {
  const c = await open(answer, 'assets', box);
  await c.until(() => !c.text(c.find('table[aria-label="assets"] tbody')).includes('…'), 'what is in the files');
  return c;
}

test('K_C43 the files say every track, the size and when the package was checked', async () => {
  const c = await filled(server.answer);
  assert.deepEqual(heads(c), ['kind', 'storage', 'path', 'video', 'audio', 'subtitles', 'size', 'checked']);
  const [original, pkg, deleted] = cells(c);
  assert.equal(c.text(original.video), 'HEVC 10 bit · 1920 × 804 · SDR · 2.0 Mbit/s');
  assert.deepEqual(lines(c, original.audio), ['English AAC 5.1']);
  assert.equal(c.text(original.subtitles), 'none');
  assert.equal(c.text(original.size), '2.6 GB');
  assert.equal(c.text(original.checked), '—');
  assert.equal(c.text(pkg.video), 'HEVC 10 bit · 1920 × 804 · SDR · copied');
  assert.deepEqual(lines(c, pkg.audio), ['English AAC 2.0', 'English E-AC-3 5.1']);
  // the original has no subtitle: the package's were all added later, and say
  // so; the kinds are the tab subtitles' words
  assert.deepEqual(lines(c, pkg.subtitles), ['German added', 'English CC added', 'Chinese (Simplified) added']);
  assert.equal(c.text(pkg.checked), '29 Oct 2026 · every file');
  // a deleted original still says what it had
  assert.equal(c.text(deleted.video), 'MPEG-2 8 bit · 720 × 576');
  assert.deepEqual(lines(c, deleted.audio), ['German MP2 2.0']);
  assert.deepEqual(lines(c, deleted.subtitles), ['German foreign-language parts']);
  await c.close();
});

test('K_C43 a value is never broken: a line breaks after a dot or after a language', async () => {
  const c = await filled(server.answer);
  const [original, pkg] = cells(c);
  const whole = (td: Element) => Array.from(td.querySelectorAll('.kat__nowrap')).map((x) => c.text(x));
  assert.deepEqual(whole(original.video), ['HEVC 10 bit ·', '1920 × 804 ·', 'SDR ·', '2.0 Mbit/s']);
  assert.deepEqual(whole(original.audio), ['English', 'AAC 5.1']);
  assert.deepEqual(whole(pkg.subtitles), ['German', 'added', 'English', 'CC added', 'Chinese (Simplified)', 'added']);
  assert.deepEqual(whole(pkg.checked), ['29 Oct 2026 ·', 'every file']);
  // nothing of a value stands outside what is kept whole, and a copy of the
  // text has plain spaces
  assert.equal(c.text(original.video), whole(original.video).join(' '));
  assert.doesNotMatch(original.video.textContent ?? '', /\u00a0|\u2011/);
  await c.close();
});

test('K_C43 many tracks show four, then a button that opens the rest and folds them again', async () => {
  const c = await filled(many.answer);
  const pkg = () => cells(c)[1];
  const four = ['English AAC 2.0', 'German AAC 2.0', 'French AAC 2.0', 'Italian AAC 2.0'];
  assert.deepEqual(lines(c, pkg().audio), [...four, '+9']);
  assert.equal(lines(c, pkg().subtitles).at(-1), '+27');
  const button = pkg().audio.querySelector('button')!;
  const says = () => [c.text(button), button.getAttribute('aria-label'), button.getAttribute('aria-expanded')];
  assert.deepEqual(says(), ['+9', 'audio +9', 'false']);
  button.focus();
  await c.click(button);
  // the same button, behind the list, with the focus it had
  assert.equal(pkg().audio.querySelector('button'), button);
  assert.equal(button.ownerDocument.activeElement, button);
  assert.deepEqual(says(), ['−9', 'audio −9', 'true']);
  assert.equal(lines(c, pkg().audio).length, 14);
  assert.deepEqual(lines(c, pkg().audio).slice(-2), ['English AAC 2.0 commentary', '−9']);
  // the other lists stay as they were
  assert.equal(lines(c, pkg().subtitles).length, 5);
  await c.click(pkg().subtitles.querySelector('button')!);
  assert.equal(lines(c, pkg().subtitles).length, 32);
  await c.click(button);
  assert.deepEqual(lines(c, pkg().audio), [...four, '+9']);
  assert.deepEqual(says(), ['+9', 'audio +9', 'false']);
  await c.close();
});

test('K_C43 what is in the files is read again when the title’s files change', async () => {
  let packaged = false;
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const c = await filled(async (a) => {
    const res = await server.answer(a);
    const item = (res.data as { item?: { assets?: { id: string }[] } } | undefined)?.item;
    if (!item?.assets) return res;
    const contents = /ItemFiles/.test(a.query);
    // an episode's page reads itself again as the catalog changes
    if (!contents) Object.assign(item, { type: 'episode', series: { id: 's001', title: 'A Made-up Series' } });
    // a packaging: the package is a new file
    if (packaged) item.assets = item.assets.map((x, i) => (i === 1 ? { ...x, id: `${x.id}-new` } : x));
    if (packaged && contents) await held;
    return res;
  });
  const before = c.text(cells(c)[1].video);
  assert.equal(c.requests(/ItemFiles/).length, 1);
  packaged = true;
  await c.note({ type: 'item', itemId: 'm001' });
  await c.until(() => c.requests(/ItemFiles/).length === 2, 'the files asked again');
  // the new package waits; what stood of the other files stays
  await c.until(() => c.text(cells(c)[1].video) === '…', 'the new package');
  assert.equal(c.text(cells(c)[0].video), 'HEVC 10 bit · 1920 × 804 · SDR · 2.0 Mbit/s');
  release();
  await c.until(() => c.text(cells(c)[1].video) !== '…', 'the answer');
  assert.equal(c.text(cells(c)[1].video), before);
  assert.equal(c.requests(/ItemFiles/).length, 2);
  await c.close();
});

test('K_C43 a second reading that fails says so, and what stood there stays', async () => {
  let packaged = false;
  const c = await filled(async (a) => {
    if (packaged && /ItemFiles/.test(a.query)) return { errors: [{ message: 'the library is not there' }] };
    const res = await server.answer(a);
    const item = (res.data as { item?: { assets?: { id: string }[] } } | undefined)?.item;
    if (!item?.assets) return res;
    if (!/ItemFiles/.test(a.query)) Object.assign(item, { type: 'episode', series: { id: 's001', title: 'A Made-up Series' } });
    if (packaged) item.assets = item.assets.map((x, i) => (i === 1 ? { ...x, id: `${x.id}-new` } : x));
    return res;
  });
  const stood = c.text(cells(c)[0].video);
  assert.equal(c.find('[role="alert"]'), null);
  packaged = true;
  await c.note({ type: 'item', itemId: 'm001' });
  await c.until(() => c.find('[role="alert"]'), 'the failure');
  assert.match(c.text(c.find('[role="alert"]')), /the files/);
  assert.equal(c.text(cells(c)[0].video), stood);
  assert.equal(c.text(cells(c)[1].video), '—');
  await c.close();
});

test('K_C43 files change with their ids and their sizes', () => {
  const of = (id: string, sizeBytes: number) => filesChanged([{ id, path: '/a', sizeBytes, sizeMB: 1 }]);
  assert.equal(of('a', 1), of('a', 1));
  assert.notEqual(of('a', 1), of('b', 1));
  assert.notEqual(of('a', 1), of('a', 2));
});

test('K_C43 a language’s variant wins over what its code says', () => {
  assert.equal(fileLanguage('zh-Hant', 'Cantonese'), 'Chinese (Cantonese)');
  assert.equal(fileLanguage('zh-Hans', null), 'Chinese (Simplified)');
  assert.equal(fileLanguage('pt-BR', 'European'), 'Portuguese (European)');
  assert.equal(fileLanguage('spa', 'Latin American'), 'Spanish (Latin American)');
  assert.equal(fileLanguage('und', 'Latin American'), 'Unknown');
  assert.equal(fileLanguage(null, 'Latin American'), 'Unknown');
  assert.equal(fileLanguage('zxx', 'Latin American'), 'No dialogue');
});

// the columns of the table at a box's width, what drops under a row's first
// cell, and the first cell's own lines
const form = async (box: Box) => {
  const c = await filled(server.answer, box);
  const first = c.find('table[aria-label="assets"] tbody tr')!.children[0];
  const said = {
    heads: heads(c),
    under: c.all('.nc-dt__popin-label', first).map((x) => c.text(x)),
    file: c.all('.kat__file > span', first).map((x) => c.text(x)),
  };
  await c.close();
  return said;
};
const all = ['kind', 'storage', 'path', 'video', 'audio', 'subtitles', 'size', 'checked'];
const oneFile = ['file', 'video', 'audio', 'subtitles', 'size', 'checked'];

test('K_C43 a box wide enough has every column', async () => {
  for (const box of [1600, 1135]) {
    assert.deepEqual(await form(box), { heads: all, under: [], file: [] }, `${box} px`);
  }
});

test('K_C43 a narrower box has kind and storage above the path, and what is in a file beside it', async () => {
  for (const box of [1134, 974, 958]) {
    const said = await form(box);
    assert.deepEqual([said.heads, said.under], [oneFile, []], `${box} px`);
    assert.deepEqual(said.file.slice(0, 2), ['original', 'media']);
    assert.match(said.file[2], /^movies\/[0-9a-f]{2}\/.+\/original\.mkv$/);
  }
});

test('K_C43 the form goes by the table’s own box, not by what is around it', async () => {
  // the data table's border takes 2 px from the box around it, as in a window
  // of 1440 px
  const own = (width: number) => (at: Element) => (at.classList.contains('nc-dt') ? width : width + 2);
  assert.deepEqual((await form(own(1134))).heads, oneFile);
  assert.deepEqual((await form(own(957))).heads, ['kind', 'storage', 'path']);
});

test('K_C43 below that what is in a file drops under its row', async () => {
  for (const box of [957, 700]) {
    assert.deepEqual(await form(box), { heads: ['kind', 'storage', 'path'], under: ['video', 'audio', 'subtitles', 'size', 'checked'], file: [] }, `${box} px`);
  }
  assert.deepEqual((await form(350)).heads, ['kind']);
});

test('K_C43 a file without a record says “—”, a package never verified so', async () => {
  const c = await filled(unrecorded.answer);
  const [original, pkg] = cells(c);
  for (const td of [original.video, original.audio, original.subtitles, original.checked, pkg.video, pkg.audio, pkg.subtitles]) {
    assert.equal(c.text(td), '—');
  }
  assert.equal(c.text(pkg.checked), 'not verified yet');
  assert.equal(c.text(pkg.size), '3.1 GB');
  await c.close();
});

test('K_C43 an older katalog-manager says of a file what its catalog keeps', async () => {
  const c = await filled(older.answer);
  const [original, pkg] = cells(c);
  assert.equal(c.text(original.video), 'hevc · 1920x804');
  assert.equal(c.text(original.audio), 'aac 6ch');
  assert.equal(c.text(pkg.subtitles), '—');
  assert.equal(c.text(pkg.size), '3.1 GB');
  await c.close();
});
