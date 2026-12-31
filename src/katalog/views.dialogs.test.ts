import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// Every kind of dialog of the console, in its view: opened, its send failed,
// left and opened again. The harness's stand-in answers the reads; every
// mutation is refused.

let server: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  server = await standIn();
});
after(() => server.stop());

const MUTATION = /^\s*mutation\b/;
const refuse = (a: Asked) => (MUTATION.test(a.query) ? { status: 502 } : server.answer(a));

// a button of the page, not of a dialog, once it can be pressed
const press = async (c: Console, name: string | RegExp) =>
  c.click(await c.until(() => c.button(name)?.matches(':not([disabled])') && c.button(name), String(name)));
// an item of a row's action menu
const fromMenu = async (c: Console, menu: string | RegExp, item: string) => {
  await press(c, menu);
  await press(c, item);
};

interface Kind {
  dialog: string;
  path: string;
  open: (c: Console) => Promise<void>;
  // what a person fills in before sending
  fill?: (c: Console) => Promise<void>;
  send: string | RegExp;
  said: RegExp;
}

const item = '/katalog/item/m001';
const settings = '/katalog-manage/settings';
// identify is a title's that is not matched by hand: an album's
const album = '/katalog/item/o1';
const KINDS: Kind[] = [
  { dialog: 'identify', path: album, open: (c) => press(c, 'identify'), send: 'match', said: /couldn’t match the title/ },
  { dialog: 'edit metadata', path: item, open: (c) => press(c, 'edit'), fill: (c) => c.type(c.field('title', c.dialog()!), 'A Changed Title'), send: 'save', said: /couldn’t save the title/ },
  // its button is off until what goes is read
  { dialog: 'delete a title', path: item, open: (c) => press(c, 'delete'), fill: async (c) => void (await c.until(() => c.button(/^delete/, c.dialog()!)?.matches(':not([disabled])'), 'what goes')), send: /^delete/, said: /couldn’t delete the title/ },
  { dialog: 're-encode', path: item, open: (c) => press(c, 're-encode'), send: /^re-encode/, said: /couldn’t re-encode the title/ },
  { dialog: 'a track’s language', path: `${item}?tab=tracks`, open: (c) => fromMenu(c, /^actions for audio/, 'set language'), send: 'save', said: /couldn’t set the language of/ },
  { dialog: 'retry all failed', path: '/katalog-manage/processing', open: (c) => press(c, /retry all failed/), send: /^retry \d/, said: /couldn’t retry the failed steps/ },
  {
    dialog: 'process again',
    path: '/katalog-manage/rules',
    open: async (c) => {
      await c.click(await c.until(() => c.all('.kat__scrollbox button[aria-label^="actions for "]').find((b) => !(b as HTMLButtonElement).disabled)));
      await press(c, 'process again');
    },
    send: /^process/,
    said: /couldn’t /,
  },
  {
    dialog: 'set a key',
    path: settings,
    open: (c) => fromMenu(c, /^actions for tmdb/i, 'set'),
    fill: (c) => c.type(c.field('value', c.dialog()!), 'a-made-up-key'),
    send: 'set',
    said: /couldn’t /,
  },
  { dialog: 'edit a setting', path: settings, open: (c) => fromMenu(c, 'actions for library.reencode.rate', 'edit'), send: 'save', said: /couldn’t / },
  { dialog: 'delete a setting', path: settings, open: (c) => fromMenu(c, 'actions for library.reencode.rate', 'delete'), send: /^delete/, said: /couldn’t / },
];

test('a view left while its send is under way: the failure shows on the page the admin is on', async () => {
  let fail!: () => void;
  const held = new Promise<Answered>((resolve) => {
    fail = () => resolve({ status: 502 });
  });
  const c = await openConsole(album, (a) => (MUTATION.test(a.query) ? held : server.answer(a)));
  await press(c, 'identify');
  await c.click((await c.until(() => c.dialog(), 'the dialog')) && c.button('match', c.dialog()!));
  await c.click(c.find('a[href="/katalog/movies"]'));
  await c.until(() => !c.dialog() && !c.button('identify'), 'the title’s page left');
  assert.doesNotMatch(c.text(), /couldn’t match the title/);
  fail();
  await c.until(() => /couldn’t match the title/.test(c.text()), 'the failure above the views');
  assert.match(c.text(), /server problem/);
  assert.equal(c.requests(MUTATION).length, 1);
  await c.close();
});

for (const k of KINDS) {
  test(`${k.dialog}: a failed send shows in the dialog, and the dialog opened again shows no failure and sends again`, async () => {
    const c = await openConsole(k.path, refuse);
    const sends = () => c.requests(MUTATION).length;
    const send = async () => {
      await k.open(c);
      await c.until(() => c.dialog(), 'the dialog');
      assert.doesNotMatch(c.text(c.dialog()), k.said, 'no failure of an earlier send');
      await k.fill?.(c);
      await c.click(c.button(k.send, c.dialog()!));
      await c.until(() => k.said.test(c.text(c.dialog())), 'the failure in the dialog');
      assert.match(c.text(c.dialog()), /server problem/);
    };
    await send();
    assert.equal(sends(), 1);
    await c.click(c.button('cancel', c.dialog()!));
    assert.ok(!c.dialog(), 'the dialog is closed');
    await send();
    assert.equal(sends(), 2);
    await c.close();
  });
}

test('K.C4: updated in the list of API keys is the date cell', async () => {
  const c = await openConsole(settings, server.answer);
  const time = await c.until(() => c.find('.kat__keys .nc-cell-date time'), 'the date cell of a set key');
  assert.match(time.getAttribute('title') ?? '', /\d{1,2}:\d\d/);
  assert.doesNotMatch(c.text(c.find('.kat__keys')), /\d{4}, \d\d:\d\d/);
  await c.close();
});
