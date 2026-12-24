import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// K.C6: a title's page with each field's source, and its fields written one by
// one, driven against the harness's stand-in. Each test has a title of its
// own, as the stand-in keeps what was written.

let server: Awaited<ReturnType<typeof standIn>>;
let older: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  [server, older] = await Promise.all([standIn(), standIn('old')]);
});
after(() => {
  server.stop();
  older.stop();
});

const WRITE = /mutation[^{]*\{\s*updateItemFields/;
const MUTATION = /^\s*mutation\b/;

type Answer = (a: Asked) => Answered | Promise<Answered>;

async function open(id: string, answer: Answer = server.answer) {
  const c = await openConsole(`/katalog/item/${id}`, answer);
  await c.until(() => c.button('edit'), 'the title’s page');
  return c;
}

const edit = async (c: Console) => {
  await c.click(c.button('edit'));
  return c.until(() => c.dialog(), 'the dialog');
};
const field = (c: Console, label: string) => c.field(label, c.dialog()!);
const save = (c: Console) => c.click(c.button('save', c.dialog()!));
const writes = (c: Console) => c.requests(WRITE);
const giveBack = (c: Console, name: string) => c.button(`use the catalog’s value for ${name}`, c.dialog()!);
/** The fields' table: field → [value, source]. */
const table = (c: Console) =>
  Object.fromEntries(
    c.all('table[aria-label="fields"] tbody tr').map((tr) => {
      const [name, value, source] = Array.from(tr.children).map((td) => c.text(td as Element));
      return [name, [value, source]];
    }),
  );
/** A dialog's field: its input's value and its label. */
const labelled = (c: Console, label: string) => c.text(c.all('label', c.dialog()!).find((l) => c.text(l).startsWith(label)));
const refuses = (code: string, extensions: Record<string, unknown> = {}, message = 'the server’s words'): Answer => (a) =>
  MUTATION.test(a.query) ? { errors: [{ message, extensions: { code, ...extensions } }] } : server.answer(a);

test('the page shows each field with its value and where it comes from', async () => {
  const c = await open('m001');
  const rows = table(c);
  assert.deepEqual(Object.keys(rows), ['title', 'sort title', 'original title', 'year', 'tagline', 'description', 'genres', 'tags', 'minimum age']);
  assert.equal(rows['original title'].join('|'), 'Die Laterne am Fluss|by hand');
  assert.equal(rows.year[1], 'files');
  assert.equal(rows.title[1], 'enrichment');
  assert.equal(rows['sort title'][1], 'file name');
  assert.equal(rows.genres.join('|'), 'drama, mystery|enrichment');
  assert.equal(rows['minimum age'].join('|'), '12|enrichment');
  // said once: the overview's facts do not repeat them
  const overview = c.text(c.find('[aria-label="overview"]'));
  assert.doesNotMatch(overview, /genres|tags|description/);
  assert.match(overview, /runtime/);
  assert.doesNotMatch(c.text(), /ENRICHMENT|FILE_NAME|MANUAL/);
  await c.close();
});

test('an empty field with no source is a dash twice, one emptied by hand says by hand', async () => {
  const c = await open('m002', async (a) => {
    const r = await server.answer(a);
    const item = (r.data as { item?: Record<string, unknown> })?.item;
    if (item) Object.assign(item, { tagline: null, tags: [], fieldSources: { ...(item.fieldSources as object), tagline: null, tags: 'MANUAL' } });
    return r;
  });
  assert.deepEqual(table(c).tagline, ['—', '—']);
  assert.deepEqual(table(c).tags, ['—', 'by hand']);
  await c.close();
});

test('saving one field sends that field alone, locks nothing, and shows the answer, not what was typed', async () => {
  // the answer differs from what was typed: another admin changed the tagline
  const c = await open('m003', async (a) => {
    const r = await server.answer(a);
    if (WRITE.test(a.query)) Object.assign((r.data as { updateItemFields: object }).updateItemFields, { tagline: 'Another admin’s line.' });
    return r;
  });
  const before = table(c);
  await edit(c);
  await c.type(field(c, 'title'), '  Vellmar Station  ');
  await save(c);
  await c.until(() => !c.dialog(), 'the dialog closed');
  assert.equal(writes(c).length, 1);
  assert.deepEqual(writes(c)[0].variables, { id: 'm003', set: { title: 'Vellmar Station' } });
  assert.equal(c.requests(/updateItem\s*\(|setItemGenres|setItemTags/).length, 0, 'no second write');
  await c.until(() => table(c).title[1] === 'by hand', 'the new source');
  assert.equal(table(c).title[0], 'Vellmar Station');
  assert.equal(table(c).tagline[0], 'Another admin’s line.');
  assert.deepEqual(table(c).genres, before.genres);
  assert.deepEqual(table(c)['minimum age'], before['minimum age']);
  assert.doesNotMatch(c.text(c.find('.kat__obj-head')), /locked/);
  assert.match(c.text(), /saved/);
  await c.close();
});

test('genres and tags are written by the one call, as lists', async () => {
  const c = await open('m004');
  await edit(c);
  await c.type(field(c, 'genres'), 'drama, western');
  await c.type(field(c, 'tags'), '');
  await save(c);
  await c.until(() => writes(c).length === 1, 'the write');
  assert.deepEqual(writes(c)[0].variables, { id: 'm004', set: { genres: ['drama', 'western'], tags: null } });
  assert.equal(c.requests(MUTATION).length, 1);
  await c.close();
});

test('a save with nothing changed writes nothing and says so', async () => {
  const c = await open('m005');
  await edit(c);
  await save(c);
  await c.until(() => !c.dialog() && /no changes/.test(c.text()), 'the toast');
  assert.equal(c.requests(MUTATION).length, 0);
  await c.close();
});

test('a field emptied is sent as null; a field given back is named to give back, and nothing is set', async () => {
  const c = await open('m006');
  await edit(c);
  await c.type(field(c, 'description'), '');
  await c.type(field(c, 'tagline'), 'typed and not saved');
  // only a field that is by hand can be given back
  assert.equal(c.all('button[aria-label^="use the catalog’s value"]', c.dialog()!).length, 3);
  assert.equal(giveBack(c, 'title'), null);
  await c.click(giveBack(c, 'original title'));
  await c.until(() => field(c, 'original title').value === 'La lanterne sur le fleuve', 'the answer’s value');
  assert.deepEqual(writes(c)[0].variables, { id: 'm006', back: ['ORIGINAL_TITLE'] });
  assert.ok(c.dialog(), 'the dialog stays');
  assert.match(labelled(c, 'original title'), /enrichment$/);
  assert.equal(giveBack(c, 'original title'), null);
  await c.until(() => document.activeElement === field(c, 'original title'), 'the focus on the field');
  assert.equal(table(c)['original title'].join('|'), 'La lanterne sur le fleuve|enrichment');
  // what was typed elsewhere is kept, and is what the next save sends
  assert.equal(field(c, 'tagline').value, 'typed and not saved');
  await save(c);
  await c.until(() => writes(c).length === 2, 'the save');
  assert.deepEqual(writes(c)[1].variables, { id: 'm006', set: { tagline: 'typed and not saved', description: null } });
  await c.close();
});

test('ITEM_FIELD: the message stands at the field it names, the dialog open with what was typed', async () => {
  const said = /Use a year from 1888 to 2100\./;
  const c = await open('m007', refuses('ITEM_FIELD', { field: 'YEAR' }, 'Use a year from 1888 to 2100.'));
  await edit(c);
  await c.type(field(c, 'year'), '3000');
  await save(c);
  await c.until(() => said.test(c.text(c.dialog())), 'the message');
  assert.equal(field(c, 'year').getAttribute('aria-invalid'), 'true');
  const described = field(c, 'year').getAttribute('aria-describedby')!;
  assert.match(c.text(document.getElementById(described)), said);
  assert.equal(field(c, 'title').getAttribute('aria-invalid'), null);
  assert.equal(field(c, 'year').value, '3000');
  await c.until(() => document.activeElement === field(c, 'year'), 'the focus on the field');
  assert.doesNotMatch(c.text(), /couldn’t save the title/, 'no banner beside it');
  // typing again takes the message away
  await c.type(field(c, 'year'), '2000');
  assert.doesNotMatch(c.text(c.dialog()), said);
  await c.close();
});

test('ENRICHMENT_UNAVAILABLE stands at the field given back', async () => {
  const c = await open('m008', refuses('ENRICHMENT_UNAVAILABLE'));
  await edit(c);
  await c.type(field(c, 'title'), 'typed');
  await c.click(giveBack(c, 'description'));
  await c.until(() => /enrichment: no answer/.test(c.text(c.dialog())), 'the message');
  assert.equal(field(c, 'description').getAttribute('aria-invalid'), 'true');
  assert.equal(c.all('[aria-invalid="true"]', c.dialog()!).length, 1);
  assert.equal(field(c, 'title').value, 'typed');
  assert.ok(giveBack(c, 'description'), 'still by hand');
  assert.doesNotMatch(c.text(c.dialog()), /the server’s words|couldn’t/);
  await c.close();
});

for (const [code, words] of [['CATALOG_BUSY', 'catalog busy'], ['CATALOG_FAILED', 'catalog failed']]) {
  test(`${code}: “${words}” in the dialog, what was typed kept`, async () => {
    const c = await open('m009', refuses(code));
    await edit(c);
    await c.type(field(c, 'title'), 'typed');
    await save(c);
    await c.until(() => c.text(c.dialog()).includes(words), 'the banner');
    assert.equal(field(c, 'title').value, 'typed');
    assert.doesNotMatch(c.text(c.dialog()), new RegExp(code));
    await c.close();
  });
}

test('a year that is no number is said at the field, and nothing is sent', async () => {
  const c = await open('m010');
  await edit(c);
  await c.type(field(c, 'year'), 'soon');
  await save(c);
  await c.until(() => /not a whole number/.test(c.text(c.dialog())), 'the message');
  assert.equal(c.requests(MUTATION).length, 0);
  assert.equal(field(c, 'year').value, 'soon');
  await c.close();
});

test('a refusal that comes after the dialog was left is the page’s banner', async () => {
  let fail!: () => void;
  const held = new Promise<Answered>((resolve) => {
    fail = () => resolve({ errors: [{ message: 'Use a year from 1888 to 2100.', extensions: { code: 'ITEM_FIELD' } }] });
  });
  const c = await open('m011', (a) => (MUTATION.test(a.query) ? held : server.answer(a)));
  await edit(c);
  await c.type(field(c, 'year'), '3000');
  await save(c);
  await c.click(c.button('cancel', c.dialog()!));
  fail();
  await c.until(() => /couldn’t save the title/.test(c.text()), 'the page’s banner');
  await c.close();
});

test('leaving drops what was typed, as the other dialogs do', async () => {
  const c = await open('m012');
  await edit(c);
  await c.type(field(c, 'title'), 'typed');
  await c.click(c.button('cancel', c.dialog()!));
  await edit(c);
  assert.notEqual(field(c, 'title').value, 'typed');
  assert.equal(c.requests(MUTATION).length, 0);
  await c.close();
});

test('the dialog says changed fields are by hand, not that the title locks', async () => {
  const c = await open('m013');
  await edit(c);
  assert.equal(c.text(c.find('[aria-label="saving"]', c.dialog()!)), 'changed fieldsby hand');
  assert.doesNotMatch(c.text(c.dialog()), /locked|unlock/);
  await c.close();
});

test('a title locked before is unlocked by updateItem, as before', async () => {
  const c = await open('m014', async (a) => {
    const r = await server.answer(a);
    const item = (r.data as { item?: Record<string, unknown> })?.item;
    if (item) item.metadataLocked = true;
    return r;
  });
  await edit(c);
  await c.click(c.button('unlock', c.dialog()!));
  await c.until(() => !c.dialog(), 'the dialog closed');
  assert.equal(c.requests(MUTATION).length, 1);
  assert.deepEqual(c.requests(MUTATION)[0].variables, { id: 'm014', input: { metadataLocked: false } });
  await c.close();
});

test('a catalog without the sources: no table, and the dialog of before, which locks and says so', async () => {
  const c = await open('m001', older.answer);
  assert.equal(c.find('table[aria-label="fields"]'), null);
  assert.match(c.text(c.find('[aria-label="overview"]')), /genresdrama/);
  await edit(c);
  assert.equal(c.all('input, textarea', c.dialog()!).length, 4);
  assert.match(c.text(c.dialog()), /after savinglocked/);
  await c.type(field(c, 'title'), 'typed');
  await save(c);
  await c.until(() => !c.dialog(), 'saved');
  assert.equal(writes(c).length, 0);
  const { year, ...input } = c.requests(MUTATION)[0].variables.input as Record<string, unknown>;
  assert.equal(typeof year, 'number');
  assert.deepEqual(input, { title: 'typed', tagline: '', description: 'A made-up title of the harness.', metadataLocked: true });
  await c.close();
});

test('a catalog that answers no sources is as one without them', async () => {
  const c = await open('m015', async (a) => {
    const r = await server.answer(a);
    const item = (r.data as { item?: Record<string, unknown> })?.item;
    if (item) item.fieldSources = null;
    return r;
  });
  assert.equal(c.find('table[aria-label="fields"]'), null);
  await edit(c);
  assert.equal(c.all('input, textarea', c.dialog()!).length, 4);
  await c.close();
});
