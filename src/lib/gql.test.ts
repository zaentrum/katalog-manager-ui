import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { NO_ANSWER } from './errors.ts';

// useGql driven as React runs it (as usedialog.test.ts drives useDialog): the
// bundler that vite brings compiles the hook, with the harness's stand-in for
// the sign-in, and react-dom/server renders it once; the request goes out
// through a fetch the test replaces.
const root = fileURLToPath(new URL('../../', import.meta.url));
const entry = `
  import { createElement as h } from 'react';
  import { renderToString } from 'react-dom/server';
  import { useGql } from './src/lib/gql';
  export function hook() {
    let gql;
    renderToString(h(function View() { gql = useGql(); return null; }));
    return gql;
  }
`;

async function load(): Promise<() => (query: string) => Promise<unknown>> {
  const built = await build({
    stdin: { contents: entry, resolveDir: root, loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent',
    plugins: [
      {
        name: 'signed-in',
        setup(b) {
          b.onResolve({ filter: /^react-oidc-context$/ }, () => ({ path: 'react-oidc-context', namespace: 'signed-in' }));
          b.onLoad({ filter: /.*/, namespace: 'signed-in' }, () => ({
            contents: 'export const useAuth = () => ({ user: { access_token: "t" } });',
            loader: 'js',
          }));
        },
      },
    ],
    define: { 'import.meta.env': '{}' },
  });
  const mod = { exports: {} as { hook: () => (query: string) => Promise<unknown> } };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, createRequire(root + 'x.js'));
  return mod.exports.hook;
}

async function withFetch<T>(fetcher: () => Promise<unknown>, run: () => Promise<T>): Promise<T> {
  const was = globalThis.fetch;
  globalThis.fetch = fetcher as unknown as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = was;
  }
}

test('a request the network did not answer is marked, as the console’s one place for it, whatever the browser called it', async () => {
  const gql = (await load())();
  for (const words of ['Failed to fetch', 'Load failed', 'something the browser made up']) {
    await withFetch(
      async () => {
        throw new TypeError(words);
      },
      () => assert.rejects(gql('{ x }'), { message: NO_ANSWER + words }),
    );
  }
});

test('what goes wrong after the answer came, or is not a TypeError, is not marked as no answer', async () => {
  const gql = (await load())();
  await withFetch(
    async () => {
      throw new DOMException('aborted', 'AbortError');
    },
    () => assert.rejects(gql('{ x }'), (e: Error) => !e.message.startsWith(NO_ANSWER)),
  );
  await withFetch(
    async () => ({ ok: false, status: 502 }),
    () => assert.rejects(gql('{ x }'), { message: 'katalog-manager 502' }),
  );
});
