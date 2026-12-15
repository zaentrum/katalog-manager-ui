import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import type { Sink } from './outcome.ts';
import type { Answer } from './words.ts';

// useDialog driven as React runs it: the bundler that vite brings compiles the
// hook, and react-dom/server runs its hooks once per render, which is one
// visit of a view. A send is called from the result, as the view's handlers do.
const root = fileURLToPath(new URL('../../', import.meta.url));
const entry = `
  import { createElement as h } from 'react';
  import { renderToString } from 'react-dom/server';
  import { useDialog } from './src/katalog/useOutcome';
  export function visit(key, page, open, landed) {
    let hook;
    function View() {
      hook = useDialog(!!open, page, key, landed);
      return h('span', null, hook.busy ? 'sending' : 'idle');
    }
    return { hook, markup: renderToString(h(View)), get dialog() { return hook; } };
  }
`;

interface Hook {
  busy: boolean;
  box: { enter: () => void };
  send: (asked: string, run: () => Promise<Answer>, close: () => void) => Promise<boolean>;
}
interface Visit {
  dialog: Hook;
  markup: string;
}

async function load(): Promise<(key: string, page: Sink, open?: boolean, landed?: () => void) => Visit> {
  const built = await build({
    stdin: { contents: entry, resolveDir: root, loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent',
    loader: { '.css': 'empty', '.svg': 'dataurl', '.woff2': 'empty', '.woff': 'empty', '.png': 'dataurl' },
  });
  const mod = { exports: {} as { visit: (key: string, page: Sink, open?: boolean, landed?: () => void) => Visit } };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, createRequire(root + 'x.js'));
  return mod.exports.visit;
}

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
  assert.match(first.markup, /idle/);
  const slow = pending(requests);
  const sending = first.dialog.send('couldn’t match the title', slow.run, () => {});
  // the view is left and entered again: a new hook, the same send under way
  const again = visit('identify m1', page);
  assert.match(again.markup, /sending/, 'the second visit shows the send under way');
  assert.equal(await again.dialog.send('couldn’t match the title', pending(requests).run, () => {}), false);
  assert.equal(requests.n, 1, 'one request');
  // another target, or another action, is its own send
  const other = pending(requests);
  const otherSend = visit('identify m2', page).dialog.send('couldn’t match the title', other.run, () => {});
  const another = pending(requests);
  const anotherSend = visit('edit m1', page).dialog.send('couldn’t save the title', another.run, () => {});
  assert.equal(requests.n, 3);
  slow.end();
  other.end();
  another.end();
  assert.equal(await sending, true);
  assert.equal(await otherSend, true);
  assert.equal(await anotherSend, true);
  // freed with the answer: the next visit shows idle and sends
  assert.match(visit('identify m1', page).markup, /idle/);
  const next = pending(requests);
  const nextSend = visit('identify m1', page).dialog.send('couldn’t match the title', next.run, () => {});
  next.end();
  assert.equal(await nextSend, true);
  assert.equal(requests.n, 4);
});

test('a view entered again with its dialog open lands when the send its first visit started was done: once, with one request', async () => {
  const visit = await load();
  const requests = { n: 0 };
  const slow = pending(requests);
  const sending = visit('identify m9', page).dialog.send('couldn’t match the title', slow.run, () => {});
  const landed: string[] = [];
  const again = visit('identify m9', page, true, () => landed.push('landed'));
  // a render to a string runs no effect: the view enters here
  again.dialog.box.enter();
  assert.match(again.markup, /sending/);
  assert.equal(await again.dialog.send('couldn’t match the title', pending(requests).run, () => {}), false);
  slow.end();
  assert.equal(await sending, true);
  assert.deepEqual(landed, ['landed']);
  assert.equal(requests.n, 1);
  assert.match(visit('identify m9', page, true).markup, /idle/);
});
