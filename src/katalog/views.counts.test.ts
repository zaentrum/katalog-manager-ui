import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// A title's tabs and the failed steps as the views draw them, against the
// harness's stand-in: the count of the tracks tab and a series' count of
// episodes from the page's one query, a movie's year in the failed steps, and a
// katalog-manager that has neither.

let server: Awaited<ReturnType<typeof standIn>>;
let older: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  [server, older] = await Promise.all([standIn(), standIn('old')]);
});
after(() => {
  server.stop();
  older.stop();
});

const tab = (c: Console, name: string) => c.all('[role="tab"]').map((t) => c.text(t)).find((t) => t.startsWith(name));

const head = (c: Console) => c.all('.kat__facts-row > *').map((f) => c.text(f)).join(' | ');

test('a title’s tracks tab and a series’ head carry the server’s counts, from the page’s one query of the title', async () => {
  for (const [path, tracks, episodes] of [['/katalog/item/m001', 'tracks4', null], ['/katalog/item/s1', undefined, '8'], ['/katalog/item/s4', undefined, '0']] as const) {
    const c = await openConsole(path, server.answer);
    await c.until(() => tab(c, 'diagnostics'));
    assert.equal(tab(c, 'tracks'), tracks, `${path} tracks`);
    assert.equal(tab(c, 'episodes'), undefined, `${path}: no tab episodes`);
    if (episodes === null) assert.equal(head(c), '');
    else assert.ok(head(c).includes(`episodes${episodes}ready`), `${path}: ${head(c)}`);
    // the tracks' own data is not read before the tab is opened
    assert.equal(c.requests(/query Item(Tracks)?\b/).length, 1, path);
    await c.close();
  }
});

test('a title with no count shows the tab’s name alone', async () => {
  const c = await openConsole('/katalog/item/m001', async (a) => {
    const r = await server.answer(a);
    const item = (r.data as { item?: Record<string, unknown> } | undefined)?.item;
    if (item) item.trackCount = null;
    return r;
  });
  await c.until(() => tab(c, 'diagnostics'));
  assert.equal(tab(c, 'tracks'), 'tracks');
  await c.close();
});

test('a katalog-manager without the counts: the title’s page reads again without them, and its tabs have none', async () => {
  const c = await openConsole('/katalog/item/m001', older.answer);
  await c.until(() => tab(c, 'diagnostics'));
  assert.equal(tab(c, 'tracks'), 'tracks');
  assert.equal(tab(c, 'steps'), 'steps5');
  const asked = c.requests(/query Item\(/);
  assert.equal(asked.length, 2);
  // and without the views' fields, which such a server has not either
  assert.doesNotMatch(asked[1].query, /catalogStatus/);
  // the cast's own episodeCount stays
  assert.doesNotMatch(asked[1].query, /trackCount/);
  assert.equal(asked[1].query.match(/episodeCount/g)?.length, 1);
  await c.close();
});

// katalog-manager's answer where a count can't be read: the field null, and an
// error that names it by its path
const uncountable = (fields: readonly string[], more: { message: string; path?: string[] }[] = [], type?: string) => async (a: Asked): Promise<Answered> => {
  if (/enrichOne/.test(a.query)) return { data: { enrichOne: { status: 'done', message: '' } } };
  const r = await server.answer(a);
  const item = (r.data as { item?: Record<string, unknown> } | undefined)?.item;
  if (!item || !/query Item\(/.test(a.query)) return r;
  for (const f of fields) item[f] = null;
  if (type) item.type = type;
  return { ...r, errors: [...fields.map((f) => ({ message: `the ${f} of the page could not be read`, path: ['item', f] })), ...more] };
};

for (const [what, path, fields, name, type] of [
  ['the track count', '/katalog/item/m001', ['trackCount'], 'tracks', undefined],
  ['the episode count', '/katalog/item/s1', ['episodeCount'], 'episodes', undefined],
  ['both counts', '/katalog/item/m001', ['episodeCount', 'trackCount'], 'tracks', undefined],
  ['a season’s episode count, which no tab shows', '/katalog/item/s1', ['episodeCount'], 'episodes', 'season'],
] as const) {
  test(`${what} can’t be read: the title’s page is there, the tab its name alone`, async () => {
    const c = await openConsole(path, uncountable(fields, [], type));
    await c.until(() => tab(c, 'diagnostics'));
    assert.equal(tab(c, name), name === 'episodes' ? undefined : name);
    // a series whose episodes can't be counted has no number of them in its head
    if (name === 'episodes' && !type) assert.doesNotMatch(c.all('.kat__facts-row').map((f) => c.text(f)).join(), /episodes/);
    assert.doesNotMatch(c.text(), /couldn’t load|could not be read/);
    assert.equal(c.requests(/query Item\(/).length, 1);
    await c.close();
  });
}

for (const [what, other] of [
  ['another field’s error', { message: 'server problem', path: ['item', 'people'] }],
  ['an error with no path', { message: 'server problem' }],
  ['an error below a count’s path', { message: 'server problem', path: ['item', 'trackCount', 'x'] }],
] as const) {
  test(`a count that can’t be read beside ${what}: the title’s page says it couldn’t load`, async () => {
    const c = await openConsole('/katalog/item/m001', uncountable(['trackCount'], [other as { message: string; path?: string[] }]));
    await c.until(() => /couldn’t load the title/.test(c.text()));
    assert.ok(!tab(c, 'diagnostics'));
    await c.close();
  });
}

test('counts that can’t be read after an action: the page shows what the read brought, the tab its name alone', async () => {
  let acted = false;
  const failing = uncountable(['trackCount']);
  const c = await openConsole('/katalog/item/m001', async (a) => {
    if (/enrichOne/.test(a.query)) acted = true;
    if (!acted) return server.answer(a);
    const r = await failing(a);
    const item = (r.data as { item?: Record<string, unknown> }).item;
    if (item) item.tagline = 'Read again';
    return r;
  });
  await c.until(() => tab(c, 'tracks') === 'tracks4');
  await c.click(c.button('enrich'));
  await c.until(() => c.text().includes('Read again'), 'the second read’s title');
  assert.equal(tab(c, 'tracks'), 'tracks');
  await c.close();
});

for (const path of ['/katalog-manage/processing', '/katalog-manage/attention']) {
  const names = (c: Console) => c.all('button[aria-label^="actions for "]').map((b) => b.getAttribute('aria-label')).filter((n) => n?.includes('Vellmar Station'));
  const cells = (c: Console) => c.all('.kat__namecell').filter((e) => c.text(e).startsWith('Vellmar Station')).map((e) => Array.from(e.children, (part) => c.text(part)));

  test(`${path}: two movies of one title are told apart by their year, in the row and in its menu’s name`, async () => {
    const c = await openConsole(path, server.answer);
    await c.until(() => names(c).length === 2);
    assert.deepEqual(cells(c), [['Vellmar Station', '2004'], ['Vellmar Station', '2019']]);
    assert.deepEqual(names(c), ['actions for transcode, Vellmar Station, 2004', 'actions for transcode, Vellmar Station, 2019']);
    await c.close();
  });

  test(`${path}: a katalog-manager without the year lists the failed steps without it`, async () => {
    const c = await openConsole(path, older.answer);
    await c.until(() => names(c).length === 2);
    assert.deepEqual(cells(c), [['Vellmar Station'], ['Vellmar Station']]);
    assert.deepEqual(names(c), ['actions for transcode, Vellmar Station', 'actions for transcode, Vellmar Station']);
    assert.doesNotMatch(c.text(), /couldn’t load the (failed )?steps/);
    await c.close();
  });
}
