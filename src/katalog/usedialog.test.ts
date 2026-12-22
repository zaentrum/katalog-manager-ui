import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Window } from 'happy-dom';
import { compile, run } from '../../test/dom.ts';
import type { Sink } from './outcome.ts';
import type { Answer } from './words.ts';

// useDialog driven as React runs it: each visit is a view of its own, mounted
// in a DOM with its effects, and a send is called from what the hook returns,
// as the view's handlers do.

interface Hook {
  busy: boolean;
  send: (asked: string, run: () => Promise<Answer>, close: () => void) => Promise<boolean>;
}
interface Visit {
  dialog: () => Hook;
  text: () => string;
  leave: () => void;
}
type Mount = (at: unknown, key: string, page: Sink, open: boolean, landed: (() => void) | undefined) => Visit;

const ENTRY = `
  import { createElement as h } from 'react';
  import { flushSync } from 'react-dom';
  import { createRoot } from 'react-dom/client';
  import { useDialog } from './src/katalog/useOutcome';
  export function visit(at, key, page, open, landed) {
    let hook;
    function View() {
      hook = useDialog(open, page, key, landed);
      return h('span', null, hook.busy ? 'sending' : 'idle');
    }
    const root = createRoot(at);
    flushSync(() => root.render(h(View)));
    return { dialog: () => hook, text: () => at.textContent, leave: () => root.unmount() };
  }
`;

const win = new Window();
const left: Visit[] = [];
after(async () => {
  left.forEach((v) => v.leave());
  await win.happyDOM.close();
});

async function load(): Promise<(key: string, page: Sink, open?: boolean, landed?: () => void) => Visit> {
  const mount = run(win, await compile(ENTRY)).visit as Mount;
  // React runs what it must at once, outside a test's act
  (globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = false;
  return (key, page, open = false, landed) => {
    const v = mount(document.createElement('div'), key, page, open, landed);
    left.push(v);
    return v;
  };
}

// lets React run a view's effects and the renders they ask for
const rendered = () => new Promise<void>((r) => setTimeout(r, 10));

const page: Sink = { show() {}, fail() {}, clear() {}, partly() {} };

function pending(counter: { n: number }) {
  let end: () => void = () => {};
  const waiting = new Promise<void>((r) => (end = r));
  return {
    run: async (): Promise<Answer> => {
      counter.n++;
      await waiting;
      return { done: true, text: '' };
    },
    end: () => end(),
  };
}

test('the hook’s gate outlives its view: a view entered again meets the send its first visit started, and a send that ends frees it', async () => {
  const visit = await load();
  const requests = { n: 0 };
  const first = visit('identify m1', page);
  assert.equal(first.text(), 'idle');
  const slow = pending(requests);
  const sending = first.dialog().send('couldn’t match the title', slow.run, () => {});
  await rendered();
  assert.equal(first.text(), 'sending', 'the view follows its own send');
  // the view is left and entered again: a new hook, the same send under way
  first.leave();
  const again = visit('identify m1', page);
  assert.equal(again.text(), 'sending', 'the second visit shows the send under way');
  assert.equal(await again.dialog().send('couldn’t match the title', pending(requests).run, () => {}), false);
  assert.equal(requests.n, 1, 'one request');
  // another target, or another action, is its own send
  const other = pending(requests);
  const otherSend = visit('identify m2', page).dialog().send('couldn’t match the title', other.run, () => {});
  const another = pending(requests);
  const anotherSend = visit('edit m1', page).dialog().send('couldn’t save the title', another.run, () => {});
  assert.equal(requests.n, 3);
  slow.end();
  other.end();
  another.end();
  assert.equal(await sending, true);
  assert.equal(await otherSend, true);
  assert.equal(await anotherSend, true);
  await rendered();
  assert.equal(again.text(), 'idle', 'freed with the answer');
  const next = pending(requests);
  const nextSend = visit('identify m1', page).dialog().send('couldn’t match the title', next.run, () => {});
  next.end();
  assert.equal(await nextSend, true);
  assert.equal(requests.n, 4);
});

test('a view entered again with its dialog open lands when the send its first visit started was done: once, with one request', async () => {
  const visit = await load();
  const requests = { n: 0 };
  const slow = pending(requests);
  const first = visit('identify m9', page);
  const sending = first.dialog().send('couldn’t match the title', slow.run, () => {});
  first.leave();
  const landed: string[] = [];
  const again = visit('identify m9', page, true, () => landed.push('landed'));
  await rendered();
  assert.equal(again.text(), 'sending');
  assert.equal(await again.dialog().send('couldn’t match the title', pending(requests).run, () => {}), false);
  slow.end();
  assert.equal(await sending, true);
  assert.deepEqual(landed, ['landed']);
  assert.equal(requests.n, 1);
  assert.equal(visit('identify m9', page, true).text(), 'idle');
});
