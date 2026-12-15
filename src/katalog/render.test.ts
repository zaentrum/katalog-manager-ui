import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { REASONS } from './words.ts';

// What a dialog's body shows after a failure, rendered as static markup in
// node: the bundler that vite brings compiles the console's parts, and
// react-dom/server renders them. It checks what the admin sees (one cause, its
// facts, the typed text), not a send, which needs a DOM; the design system's
// modal renders nothing on a server, so its body is rendered without it.
const root = fileURLToPath(new URL('../../', import.meta.url));
const entry = `
  import { createElement as h } from 'react';
  import { renderToStaticMarkup } from 'react-dom/server';
  import { Input } from '@nalet/design-system';
  import { ProblemBanner } from './src/katalog/useOutcome';
  import { failedAs } from './src/katalog/outcome';
  export const markup = renderToStaticMarkup(
    h('div', { className: 'kat__form' },
      h(ProblemBanner, { problem: failedAs('couldn’t match the title', new Error('katalog-manager 502')) }),
      h(Input, { value: 'typed title', onChange() {} })));
`;

test('a dialog after a failure keeps what was typed and shows one cause from the list with its facts', async () => {
  const built = await build({
    stdin: { contents: entry, resolveDir: root, loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent',
    loader: { '.css': 'empty', '.svg': 'dataurl', '.woff2': 'empty', '.woff': 'empty', '.png': 'dataurl' },
  });
  const mod = { exports: {} as { markup: string } };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, createRequire(root + 'x.js'));
  const html = mod.exports.markup.replace(/<[^>]+>/g, '\n').replace(/\s*\n\s*/g, '|');
  assert.match(mod.exports.markup, /role="alert"/);
  assert.match(html, /couldn’t match the title/);
  assert.match(html, new RegExp(`cause\\|${REASONS.problem}\\|details\\|HTTP 502`));
  assert.equal((html.match(/server problem|server not reachable|server busy|rejected|not allowed|not found/g) ?? []).length, 1, 'one cause');
  assert.match(mod.exports.markup, /<input[^>]*value="typed title"/);
});
