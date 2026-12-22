import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn, type Answered, type Asked, type Console } from '../../test/dom.ts';

// The delete dialog of a title's page, against the harness's stand-in: what
// goes and what stays, the only copies, the refusals, and a removal done in
// part.

let server: Awaited<ReturnType<typeof standIn>>;
let old: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  server = await standIn();
  old = await standIn('old');
});
after(() => {
  server.stop();
  old.stop();
});

const PREVIEW = /\bremovalPreview\(/;
const DELETE = /\bdeleteItem\(/;

// the dialog's facts, each name and its value (a list's lines joined by " | ")
const facts = (c: Console) =>
  c.all('[aria-label="what goes"] .nc-facts__item, [aria-label="removed"] .nc-facts__item', c.dialog()!).map((item) => {
    const value = c.find('dd', item)!;
    const lines = c.all('.kat__line', value);
    return `${c.text(c.find('dt', item))}: ${lines.length ? lines.map((l) => c.text(l)).join(' | ') : c.text(value)}`;
  });
const boxes = (c: Console) => c.all('input[type="checkbox"]', c.dialog()!) as HTMLInputElement[];
const [FILES, PACKAGES] = [0, 1];
const tick = (c: Console, box: number) => c.click(boxes(c)[box]);
// the button that sends: the last of the dialog's buttons
const sender = (c: Console) => c.button(/^(delete|try again)/, c.find('.nc-modal__footer', c.dialog()!)!) as HTMLButtonElement;
const typed = (c: Console) => c.find('input[autocomplete="off"]', c.dialog()!) as HTMLInputElement;
const focused = () => {
  const at = document.activeElement;
  const dialog = document.querySelector('[role="dialog"]');
  return Boolean(dialog?.contains(at)) && !at?.matches(':disabled');
};

// opens a title's page and its delete dialog, read
async function open(id: string, answer: (a: Asked) => Answered | Promise<Answered> = server.answer) {
  const c = await openConsole(`/katalog/item/${id}`, answer);
  await c.click(await c.until(() => c.button('delete'), 'the delete button'));
  await c.until(() => c.dialog() && !c.find('.nc-spinner', c.dialog()!), 'what goes');
  return c;
}

test('a season’s dialog gives the number of its episodes, and its button names them', async () => {
  const c = await open('s1s1');
  assert.deepEqual(facts(c), ['episodes: 4', 'media files: kept', 'packages: kept', 'undo: none']);
  assert.equal(c.text(sender(c)), 'delete season + episodes');
  await c.close();
});

test('where a package is the only copy the box says so with the number of titles, is off at first, and never says regenerable', async () => {
  const c = await open('s1');
  assert.deepEqual(boxes(c).map((b) => b.checked), [false, false]);
  assert.match(c.text(c.dialog()), /delete packages warning: ?only copy: 3 titles/);
  assert.doesNotMatch(c.text(c.dialog()), /regenerable/);
  assert.ok(!facts(c).some((f) => f.startsWith('gone for good')), 'kept, so nothing goes for good');
  assert.doesNotMatch(c.text(c.dialog()), /kept on disk/);
  await tick(c, PACKAGES);
  assert.deepEqual(facts(c), [
    'seasons: 2',
    'episodes: 8',
    'media files: kept',
    'packages: 8',
    'gone for good: Pellam Bay · S01E01 · Chapter 1 | Pellam Bay · S01E02 · Chapter 2 | Pellam Bay · S02E03 · Chapter 3',
    'undo: none',
  ]);
  // what the server keeps, and why, under details
  assert.match(c.text(c.dialog()), /kept on disk: 1/);
  assert.match(c.text(c.dialog()), /is a file of item s9e1 too/);
  await tick(c, FILES);
  assert.ok(facts(c).includes('media files: 5'));
  assert.equal(c.text(sender(c)), 'delete series + episodes + files');
  assert.equal(sender(c).disabled, true, 'the title is typed first');
  await c.close();
});

test('packages with their originals there say regenerable, until the originals go too', async () => {
  const c = await open('s2');
  assert.match(c.text(c.dialog()), /delete packages ?regenerable/);
  assert.ok(facts(c).includes('next scan: re-imports'), 'the originals stay and are found again');
  await tick(c, FILES);
  assert.doesNotMatch(c.text(c.dialog()), /regenerable/);
  assert.ok(!facts(c).some((f) => f.startsWith('next scan')), facts(c).join());
  await c.close();
});

test('K.C1: what deletes is on a danger button, with files ticked or not', async () => {
  const c = await open('s2');
  assert.ok(sender(c).classList.contains('nc-btn--danger'), `no box ticked: ${sender(c).className}`);
  await tick(c, FILES);
  assert.ok(sender(c).classList.contains('nc-btn--danger'), `files ticked: ${sender(c).className}`);
  await c.close();
});

test('K.C1: a press on a file’s path ticks nothing: the path stands beside its box, not in the label', async () => {
  const c = await open('m001');
  const path = c.find('.kat__tick-path', c.dialog()!)!;
  assert.match(c.text(path), /original\.mkv$/);
  await c.click(path);
  assert.deepEqual(boxes(c).map((b) => b.checked), [false, false], 'a press on the path');
  // in the checkbox it cannot be selected either, and it is dimmed with the box
  assert.ok(!path.closest('label, .nc-checkbox'), 'the path is no part of the checkbox');
  const described = boxes(c)[FILES].getAttribute('aria-describedby');
  assert.ok(described && c.text(path.parentElement) === c.text(c.find(`[id="${described}"]`, c.dialog()!)), 'the box is described by its paths');
  await c.close();
});

test('the delete sends the number of episodes shown; all gone, the list says so', async () => {
  const c = await open('s1');
  await c.click(sender(c));
  await c.until(() => !c.dialog() && /deleted “Pellam Bay”/.test(c.text()), 'the list’s notice');
  const [sent] = c.requests(DELETE);
  assert.deepEqual(sent.variables, { id: 's1', f: false, p: false, n: 8 });
  assert.equal(c.requests(PREVIEW).length, 1, 'with no box ticked nothing is read again');
  await c.close();
});

// the first delete is refused with code; the preview reads more episodes from then on
function refusing(code: string, message: string, change: (p: Record<string, unknown>) => void = () => {}) {
  let refused = false;
  return async (a: Asked): Promise<Answered> => {
    if (DELETE.test(a.query) && !refused) {
      refused = true;
      return { errors: [{ message, path: ['deleteItem'], extensions: { code } }] };
    }
    const answered = await server.answer(a);
    if (refused && PREVIEW.test(a.query)) change((answered.data as { removalPreview: Record<string, unknown> }).removalPreview);
    return answered;
  };
}

test('an episode added meanwhile: the new numbers beside the old, the title typed anew, and the next send names the new number', async () => {
  const c = await open('s1', refusing('EPISODES_CHANGED', 'nothing was removed: Pellam Bay has 9 episodes now, not the 8 expected', (p) => (p.episodes = 9)));
  await tick(c, PACKAGES);
  await c.type(typed(c), 'Pellam Bay');
  await c.click(sender(c));
  await c.until(() => facts(c).includes('episodes: 9'), 'the new numbers');
  assert.ok(facts(c).includes('episodes before: 8'), facts(c).join());
  assert.match(c.text(c.dialog()), /episodes changed/);
  assert.equal(typed(c).value, '', 'the decision is made again');
  assert.equal(boxes(c)[PACKAGES].checked, true);
  assert.equal(sender(c).disabled, true);
  assert.ok(focused(), 'the focus is in the dialog');
  await c.type(typed(c), 'Pellam Bay');
  await c.click(sender(c));
  await c.until(() => c.requests(DELETE).length === 2, 'the second send');
  assert.equal(c.requests(DELETE)[1].variables.n, 9);
  await c.close();
});

test('a busy catalog is said outright with try again, the boxes and the typed title kept', async () => {
  const c = await open('s1', refusing('CATALOG_BUSY', 'The catalog is busy. Nothing was changed. Try again.'));
  await tick(c, PACKAGES);
  await c.type(typed(c), 'Pellam Bay');
  await c.click(sender(c));
  await c.until(() => /catalog busy/.test(c.text(c.dialog())), 'the banner');
  assert.equal(c.text(sender(c)), 'try again');
  assert.equal(typed(c).value, 'Pellam Bay');
  assert.equal(boxes(c)[PACKAGES].checked, true);
  assert.ok(focused(), 'the focus is in the dialog');
  assert.equal(c.requests(PREVIEW).length, 2, 'at opening and before the send; the refusal reads nothing again');
  // another choice is another send, by its own name
  await tick(c, FILES);
  assert.equal(c.text(sender(c)), 'delete series + episodes + files');
  await tick(c, FILES);
  await c.click(sender(c));
  await c.until(() => !c.dialog(), 'the second try went through');
  assert.equal(c.requests(DELETE).length, 2);
  await c.close();
});

test('a removal that stopped: the dialog says how much went, and shows what is left', async () => {
  const c = await open(
    's1',
    refusing('REMOVAL_UNFINISHED', '4 of 11 items were removed; stopped at Chapter 5 (s1e5): media: permission denied; 7 left: Chapter 5', (p) =>
      Object.assign(p, { episodes: 4, packages: 4, onlyCopies: [] }),
    ),
  );
  await c.click(sender(c));
  await c.until(() => facts(c).includes('episodes: 4'), 'what is left');
  assert.ok(facts(c).includes('episodes before: 8'));
  assert.match(c.text(c.dialog()), /removal unfinished/);
  assert.match(c.text(c.dialog()), /removed ?4 of 11/);
  assert.match(c.text(c.dialog()), /media: permission denied/);
  assert.doesNotMatch(c.text(c.dialog()), /couldn’t delete the title/);
  assert.ok(focused(), 'the focus is in the dialog');
  await c.close();
});

test('a removal done in part stays open with what went and what was kept; closed, the list says it too', async () => {
  const errors = ['media: /media/a.mkv is a file of item m9 too, which is kept: it stays'];
  const c = await open('s1', async (a) => {
    const answered = await server.answer(a);
    if (DELETE.test(a.query)) Object.assign((answered.data as { deleteItem: object }).deleteItem, { errors, filesRemoved: 4 });
    return answered;
  });
  await tick(c, FILES);
  await tick(c, PACKAGES);
  await c.type(typed(c), 'Pellam Bay');
  sender(c).focus();
  await c.click(sender(c));
  await c.until(() => /partly deleted/.test(c.text(c.dialog())), 'the result in the dialog');
  assert.match(c.text(document.activeElement), /partly deleted/, 'the focus is on the result');
  assert.match(c.text(c.dialog()), /is a file of item m9 too/);
  assert.deepEqual(facts(c), [
    'items removed: 11',
    'media files removed: 4',
    'packages removed: 8',
    'only copies removed: Pellam Bay · S01E01 · Chapter 1 | Pellam Bay · S01E02 · Chapter 2 | Pellam Bay · S02E03 · Chapter 3',
  ]);
  assert.equal(sender(c), null, 'nothing is left to send');
  assert.equal(window.location.pathname, '/katalog/item/s1');
  assert.ok(focused(), 'the focus is in the dialog');
  await c.click(c.button('close', c.find('.nc-modal__footer', c.dialog()!)!));
  await c.until(() => !c.dialog() && /deleted “Pellam Bay”/.test(c.text()), 'the list’s notice');
  assert.match(c.text(), /is a file of item m9 too/);
  await c.close();
});

test('a preview that can’t be read: the boxes are off, a delete without files goes, and try again reads it', async () => {
  let down = true;
  const c = await open('s1', (a) => (down && PREVIEW.test(a.query) ? { status: 502 } : server.answer(a)));
  assert.match(c.text(c.dialog()), /couldn’t load what goes/);
  assert.match(c.text(c.dialog()), /server problem/);
  assert.deepEqual(boxes(c).map((b) => b.disabled), [true, true]);
  assert.deepEqual(facts(c), ['media files: kept', 'packages: kept', 'undo: none']);
  down = false;
  // the button that has the focus goes with the banner
  c.button('try again', c.dialog()!)!.focus();
  await c.click(c.button('try again', c.dialog()!));
  await c.until(() => facts(c).includes('episodes: 8'), 'the numbers');
  assert.deepEqual(boxes(c).map((b) => b.disabled), [false, false]);
  assert.ok(focused(), 'the focus is in the dialog');
  await c.close();
});

test('a preview that fails after boxes were ticked takes nothing from disk', async () => {
  let down = false;
  const answer = refusing('EPISODES_CHANGED', 'nothing was removed');
  // the preview answers until the delete is refused
  const c = await open('s1', (a) => {
    if (down && PREVIEW.test(a.query)) return { status: 502 };
    down ||= DELETE.test(a.query);
    return answer(a);
  });
  await tick(c, FILES);
  await c.type(typed(c), 'Pellam Bay');
  await c.click(sender(c));
  await c.until(() => /couldn’t load what goes/.test(c.text(c.dialog())), 'the preview failed');
  assert.deepEqual(boxes(c).map((b) => [b.checked, b.disabled]), [[false, true], [false, true]]);
  assert.equal(c.text(sender(c)), 'delete series + episodes');
  await c.click(sender(c));
  await c.until(() => c.requests(DELETE).length === 2, 'the delete without files');
  const sent = c.requests(DELETE)[1];
  assert.deepEqual(sent.variables, { id: 's1', f: false, p: false });
  assert.doesNotMatch(sent.query, /expectedEpisodes/);
  await c.close();
});

test('a server without the preview: what goes is unknown, and only a delete without files', async () => {
  const c = await open('m001', old.answer);
  assert.match(c.text(c.dialog()), /what goes: unknown/);
  assert.match(c.text(c.dialog()), /server too old/);
  assert.deepEqual(boxes(c).map((b) => b.disabled), [true, true]);
  await c.click(sender(c));
  await c.until(() => !c.dialog() && /deleted “/.test(c.text()), 'the list’s notice');
  const [sent] = c.requests(DELETE);
  assert.deepEqual(sent.variables, { id: 'm001', f: false, p: false });
  assert.doesNotMatch(sent.query, /expectedEpisodes|onlyCopies/);
  await c.close();
});

test('while a send is under way the button is off and the focus stays in the dialog', async () => {
  let answer!: (a: Answered) => void;
  const held = new Promise<Answered>((resolve) => (answer = resolve));
  const c = await open('s1', (a) => (DELETE.test(a.query) ? held : server.answer(a)));
  sender(c).focus();
  await c.click(sender(c));
  assert.equal(sender(c).disabled, true);
  assert.deepEqual(boxes(c).map((b) => b.disabled), [true, true]);
  assert.ok(focused(), 'the focus is in the dialog');
  answer({ status: 502 });
  await c.until(() => /couldn’t delete the title/.test(c.text(c.dialog())), 'the failure');
  await c.close();
});

test('while what goes is still being read, nothing can be sent', async () => {
  let answer!: (a: Answered) => void;
  const held = new Promise<Answered>((resolve) => (answer = resolve));
  const c = await openConsole('/katalog/item/s1', (a) => (PREVIEW.test(a.query) ? held : server.answer(a)));
  await c.click(await c.until(() => c.button('delete'), 'the delete button'));
  await c.until(() => c.dialog() && c.find('.nc-spinner', c.dialog()!), 'the read under way');
  assert.equal(sender(c).disabled, true);
  await c.click(sender(c));
  assert.equal(c.requests(DELETE).length, 0);
  answer({ status: 502 });
  await c.until(() => !sender(c).disabled, 'the read over');
  await c.close();
});

// the dialog's read before the send finds the server's preview changed by change
function changing(change: (p: Record<string, unknown>) => void) {
  let reads = 0;
  return async (a: Asked): Promise<Answered> => {
    const answered = await server.answer(a);
    if (PREVIEW.test(a.query) && ++reads > 1) change((answered.data as { removalPreview: Record<string, unknown> }).removalPreview);
    return answered;
  };
}

test('what goes changed since the dialog showed it: nothing is sent, the new numbers, the title typed anew', async () => {
  const c = await open('s1', changing((p) => Object.assign(p, { packages: 9, onlyCopies: ['Pellam Bay · S02E04 · Chapter 4'] })));
  await tick(c, PACKAGES);
  await c.type(typed(c), 'Pellam Bay');
  sender(c).focus();
  await c.click(sender(c));
  await c.until(() => /what goes: changed/.test(c.text(c.dialog())), 'the banner');
  assert.equal(c.requests(DELETE).length, 0);
  assert.ok(facts(c).includes('packages: 9'), facts(c).join());
  assert.ok(facts(c).includes('gone for good: Pellam Bay · S02E04 · Chapter 4'), facts(c).join());
  assert.equal(typed(c).value, '', 'the decision is made again');
  assert.equal(sender(c).disabled, true);
  assert.ok(focused(), 'the focus is in the dialog');
  // the same again is what the dialog shows: it is sent
  await c.type(typed(c), 'Pellam Bay');
  await c.click(sender(c));
  await c.until(() => c.requests(DELETE).length === 1, 'the send');
  await c.close();
});

test('where the read before a send with files fails, nothing is sent', async () => {
  let down = false;
  const c = await open('s1', (a) => (down && PREVIEW.test(a.query) ? { status: 502 } : server.answer(a)));
  await tick(c, FILES);
  await c.type(typed(c), 'Pellam Bay');
  down = true;
  await c.click(sender(c));
  await c.until(() => /couldn’t delete the title/.test(c.text(c.dialog())), 'the failure');
  assert.equal(c.requests(DELETE).length, 0);
  assert.equal(typed(c).value, 'Pellam Bay', 'nothing changed');
  await c.close();
});

test('a refused preview says refused, and no count it did not make', async () => {
  const nothing = { items: 0, seasons: 0, episodes: 0, files: 0, packages: 0, onlyCopies: [], unlinked: [], kept: [] };
  const why = 'nothing was removed: not every item under s1 is an episode or a season of it';
  const c = await open('s1', (a) => (PREVIEW.test(a.query) ? { data: { removalPreview: { ...nothing, refused: why } } } : server.answer(a)));
  assert.match(c.text(c.dialog()), /warning: ?refused/);
  assert.match(c.text(c.dialog()), /not every item under s1/);
  assert.doesNotMatch(c.text(c.dialog()), /with files/);
  assert.deepEqual(facts(c), ['undo: none']);
  await c.close();
});

test('the heading keeps the title’s case', async () => {
  const c = await open('s1');
  const heading = c.find('.nc-modal__title', c.dialog()!)!;
  assert.equal(c.text(heading), 'delete Pellam Bay');
  // the heading is set in lower case; the title in it is data, and is not
  assert.equal(c.text(c.find('.nc-keep-case', heading)), 'Pellam Bay');
  await c.close();
});
