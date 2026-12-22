import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Console } from '../../test/dom.ts';

// A title's tabs and the failed steps as the views draw them, against the
// harness's stand-in: the counts of the episodes and tracks tabs from the
// page's one query, a movie's year in the failed steps, and a katalog-manager
// that has neither.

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

test('a title’s tracks and episodes tabs carry the server’s counts, from the page’s one query of the title', async () => {
  for (const [path, tracks, episodes] of [['/katalog/item/m001', 'tracks4', undefined], ['/katalog/item/s1', undefined, 'episodes8'], ['/katalog/item/s4', undefined, 'episodes0']]) {
    const c = await openConsole(path as string, server.answer);
    await c.until(() => tab(c, 'diagnostics'));
    assert.equal(tab(c, 'tracks'), tracks, `${path} tracks`);
    assert.equal(tab(c, 'episodes'), episodes, `${path} episodes`);
    // neither tab's own data is read before the tab is opened
    assert.equal(c.requests(/query Item(Tracks)?\b|\bepisodes\s*\(seriesId/).length, 1, path as string);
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
  // the cast's own episodeCount stays
  assert.doesNotMatch(asked[1].query, /trackCount/);
  assert.equal(asked[1].query.match(/episodeCount/g)?.length, 1);
  await c.close();
});

for (const path of ['/katalog-manage/processing', '/katalog-manage/attention']) {
  const names = (c: Console) => c.all('button[aria-label^="retry "]').map((b) => b.getAttribute('aria-label')).filter((n) => n?.includes('Vellmar Station'));
  const cells = (c: Console) => c.all('.kat__namecell').filter((e) => c.text(e).startsWith('Vellmar Station')).map((e) => Array.from(e.children, (part) => c.text(part)));

  test(`${path}: two movies of one title are told apart by their year, in the row and in the retry button’s name`, async () => {
    const c = await openConsole(path, server.answer);
    await c.until(() => names(c).length === 2);
    assert.deepEqual(cells(c), [['Vellmar Station', '2004'], ['Vellmar Station', '2019']]);
    assert.deepEqual(names(c), ['retry transcode, Vellmar Station, 2004', 'retry transcode, Vellmar Station, 2019']);
    await c.close();
  });

  test(`${path}: a katalog-manager without the year lists the failed steps without it`, async () => {
    const c = await openConsole(path, older.answer);
    await c.until(() => names(c).length === 2);
    assert.deepEqual(cells(c), [['Vellmar Station'], ['Vellmar Station']]);
    assert.deepEqual(names(c), ['retry transcode, Vellmar Station', 'retry transcode, Vellmar Station']);
    assert.doesNotMatch(c.text(), /couldn’t load the (failed )?steps/);
    await c.close();
  });
}
