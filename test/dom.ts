// The console in a DOM, for the tests that drive a view: the whole app as
// main.tsx mounts it, compiled by the bundler vite brings, with the harness's
// signed-in stub and a katalog-manager the test answers for. happy-dom is the
// DOM; it lays nothing out and moves no focus on Tab (tabStops says where Tab
// goes). One open console at a time: each test file is a process of its own.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Window } from 'happy-dom';

const root = fileURLToPath(new URL('../', import.meta.url));

/** What a request asked: the GraphQL text and its variables. */
export interface Asked {
  query: string;
  variables: Record<string, unknown>;
}

/** The server's answer to a request: GraphQL's data or errors, or a status
 *  that is no answer of GraphQL's. */
export type Answered = { data?: unknown; errors?: { message: string; path?: (string | number)[]; extensions?: { code?: string } }[]; status?: number };

export interface Console {
  /** every GraphQL request so far, in order */
  asked: Asked[];
  /** the requests whose text holds what */
  requests: (what: RegExp) => Asked[];
  /** waits until done says so (it may throw meanwhile), rendering as it goes */
  until: <T>(done: () => T, what?: string) => Promise<NonNullable<T>>;
  /** an element by the selector, inside `in` or the page */
  find: (selector: string, within?: Element) => HTMLElement | null;
  all: (selector: string, within?: Element) => HTMLElement[];
  /** the button named name (its aria-label, else its text) */
  button: (name: string | RegExp, within?: Element) => HTMLElement | null;
  /** the open dialog */
  dialog: () => HTMLElement | null;
  /** the field under the label */
  field: (label: string, within?: Element) => HTMLInputElement;
  click: (el: Element | null | undefined) => Promise<void>;
  /** types into a field, or picks a select's option, as a person does */
  type: (el: HTMLInputElement, value: string) => Promise<void>;
  /** a key pressed on the element that has the focus */
  press: (key: string) => Promise<void>;
  /** where Tab stops, in order */
  tabStops: () => HTMLElement[];
  /** an element's text as one line */
  text: (el?: Element | null) => string;
  /** the module of the console the test holds a part of */
  exports: Record<string, unknown>;
  /** every request for a file so far (neither GraphQL nor the stream) */
  fetched: string[];
  /** the token each GraphQL request carried, in order */
  bearers: string[];
  /** a silent renew: the console's token from now on ends in signature */
  renew: (signature: string) => Promise<void>;
  /** an event on the catalog's live stream */
  note: (event: { type: string; itemId?: string }) => Promise<void>;
  close: () => Promise<void>;
  /** how many connections to the live stream are open */
  streams: () => number;
}

const builds = new Map<string, Promise<string>>();

// a test that failed did not close its console, whose timers would keep the
// file's process alive: what is still open is closed at the file's end
const still = new Set<() => Promise<void>>();
after(async () => {
  for (const close of still) await close();
});

// node's own globals, before a DOM's are put beside them
const NODES = new Set(Object.getOwnPropertyNames(globalThis));
const OF_THE_DOM = ['window', 'document', 'navigator', 'location', 'history', 'Event', 'CustomEvent', 'EventTarget', 'KeyboardEvent', 'MouseEvent', 'FocusEvent'];

/** The entry (TypeScript, from the repository's root) as one script for a DOM,
 *  signed in by the harness's stub; mount is the base path it runs under. */
export function compile(entry: string, mount = '/katalog'): Promise<string> {
  return build({
    stdin: { contents: entry, resolveDir: root, loader: 'ts' },
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'cjs',
    jsx: 'automatic',
    logLevel: 'silent',
    alias: { 'react-oidc-context': `${root}harness/oidc-stub.tsx` },
    define: { 'import.meta.env': JSON.stringify({ BASE_URL: `${mount}/` }), 'process.env.NODE_ENV': '"development"' },
    loader: { '.css': 'empty', '.svg': 'dataurl', '.woff2': 'empty', '.woff': 'empty', '.png': 'dataurl' },
  }).then((r) => r.outputFiles[0].text);
}

/** Puts win's globals in node's place and runs the script: its exports. */
export function run(win: Window, code: string): Record<string, unknown> {
  for (const key of new Set([...Object.getOwnPropertyNames(win), ...OF_THE_DOM])) {
    if (NODES.has(key) && !OF_THE_DOM.includes(key)) continue;
    let value = key === 'window' ? win : (win as unknown as Record<string, unknown>)[key];
    // the window's functions are called on their own (getComputedStyle, matchMedia)
    if (typeof value === 'function' && /^[a-z]/.test(key)) value = value.bind(win);
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  (globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  // React's act opens a MessageChannel a call, and node's keeps the process
  // alive: this one posts on setImmediate and holds nothing
  (globalThis as unknown as Record<string, unknown>).MessageChannel = class {
    port1: { onmessage: ((e: object) => void) | null } = { onmessage: null };
    port2 = { postMessage: () => void setImmediate(() => this.port1.onmessage?.({})) };
  };
  const mod = { exports: {} as Record<string, unknown> };
  new Function('module', 'exports', 'require', code)(mod, mod.exports, createRequire(`${root}x.js`));
  return mod.exports;
}

const APP_ENTRY = `
  import { act, createElement as h } from 'react';
  import { createRoot } from 'react-dom/client';
  import { BrowserRouter } from 'react-router-dom';
  import { App } from './src/App';
  export { act };
  export { titleDeleted } from './src/katalog/outcome';
  export { renewToken } from './harness/oidc-stub';
  export function mount(at, basename) {
    const root = createRoot(at);
    root.render(h(BrowserRouter, { basename }, h(App)));
    return root;
  }
`;

function bundle(mount: string): Promise<string> {
  let b = builds.get(mount);
  if (!b) {
    b = compile(APP_ENTRY, mount);
    builds.set(mount, b);
  }
  return b;
}

/** The harness's stand-in for katalog-manager (harness/mock-server.mjs) on a
 *  free port, as an answer for openConsole; stop ends it. state is one of its
 *  ?mock= states. */
export async function standIn(state = ''): Promise<{ answer: (a: Asked) => Promise<Answered>; stop: () => void }> {
  const node = globalThis.fetch;
  const child = spawn(process.execPath, [`${root}harness/mock-server.mjs`], { env: { ...process.env, MOCK_PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });
  const at = await new Promise<string>((resolve, reject) => {
    child.stdout.on('data', (d: Buffer) => {
      const m = /http:\/\/localhost:(\d+)/.exec(String(d));
      if (m) resolve(`http://127.0.0.1:${m[1]}`);
    });
    child.on('exit', (code) => reject(new Error(`the stand-in ended: ${code}`)));
  });
  return {
    async answer(a) {
      // node's own fetch, not the console's
      const res = await node(`${at}/api/manage/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `mock-rules=${state}` },
        body: JSON.stringify(a),
      });
      return { status: res.status, ...((await res.json()) as object) } as Answered;
    },
    stop: () => void child.kill(),
  };
}

// node's own timer: the page's turns go on where a test mocks setTimeout
const wait = globalThis.setTimeout;

/** Opens the console at path ("/katalog-manage/processing"), its GraphQL
 *  answered by answer. box: a width every box has and says it has, so what
 *  goes by a box's width (the columns a table folds) is as on such a screen,
 *  or the width of each box by itself.
 *  before: run once the DOM's globals stand, before the console is mounted. */
export async function openConsole(path: string, answer: (a: Asked) => Answered | Promise<Answered>, { box, before }: { box?: number | ((at: Element) => number); before?: () => void } = {}): Promise<Console> {
  const mount = path.startsWith('/katalog-manage') ? '/katalog-manage' : '/katalog';
  const code = await bundle(mount);
  const win = new Window({ url: `http://console.test${path}`, width: 1400, height: 900 });
  const asked: Asked[] = [];
  const bearers: string[] = [];
  const fetched: string[] = [];
  // every connection to the live stream that is open: katalog-manager sends an
  // event to each
  const streams = new Set<ReadableStreamDefaultController<Uint8Array>>();

  const fetchStub = async (input: unknown, init?: { body?: string; headers?: Record<string, string>; signal?: AbortSignal }): Promise<Response> => {
    const url = String(input);
    // the live stream is silent until a test says what happened (note)
    if (url.endsWith('/stream')) {
      return new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            streams.add(c);
            init?.signal?.addEventListener('abort', () => {
              if (streams.delete(c)) c.error(new Error('aborted'));
            });
          },
        }),
        { status: 200 },
      );
    }
    if (!url.endsWith('/query')) {
      fetched.push(url);
      return new Response('', { status: 404 });
    }
    const body = JSON.parse(init?.body ?? '{}') as Asked;
    asked.push(body);
    bearers.push(init?.headers?.Authorization ?? '');
    const { status = 200, ...json } = await answer(body);
    return new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } });
  };

  const exports = run(win, code);
  (globalThis as unknown as Record<string, unknown>).fetch = fetchStub;
  before?.();
  // happy-dom lays nothing out and its ResizeObserver says nothing
  const observer = globalThis.ResizeObserver;
  if (box !== undefined) {
    const width = typeof box === 'number' ? () => box : box;
    Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get(this: Element) {
        return width(this);
      },
    });
    win.document.documentElement.style.fontSize = '16px';
    globalThis.ResizeObserver = class {
      private readonly say: (entries: { contentRect: { width: number } }[]) => void;
      constructor(say: (entries: { contentRect: { width: number } }[]) => void) {
        this.say = say;
      }
      observe(at: Element) {
        this.say([{ contentRect: { width: width(at) } }]);
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  const act = exports.act as (f: () => unknown) => Promise<void>;
  const mountApp = exports.mount as (at: unknown, basename: string) => { unmount: () => void };

  const doc = win.document as unknown as Document;
  const at = doc.createElement('div');
  doc.body.appendChild(at);
  let app!: { unmount: () => void };
  await act(async () => {
    app = mountApp(at, mount);
  });

  const all = (selector: string, within?: Element) => Array.from((within ?? doc.body).querySelectorAll<HTMLElement>(selector));
  const find = (selector: string, within?: Element) => all(selector, within)[0] ?? null;
  const text = (el?: Element | null) => (el ?? doc.body).textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const nameOf = (el: Element) => el.getAttribute('aria-label') ?? text(el);
  const button = (name: string | RegExp, within?: Element) =>
    all('button, [role="menuitem"], [role="tab"]', within).find((b) => (typeof name === 'string' ? nameOf(b) === name : name.test(nameOf(b)))) ?? null;
  const settle = () => act(() => new Promise<void>((r) => wait(r, 5)));

  const close = async () => {
    still.delete(close);
    await act(async () => app.unmount());
    await win.happyDOM.close();
    globalThis.ResizeObserver = observer;
  };
  still.add(close);

  return {
    asked,
    requests: (what) => asked.filter((a) => what.test(a.query)),
    async until<T>(done: () => T, what = 'what the test waits for'): Promise<NonNullable<T>> {
      const end = Date.now() + 5000;
      for (;;) {
        let failure: unknown = null;
        try {
          const v = done();
          if (v) return v as NonNullable<T>;
        } catch (e) {
          failure = e;
        }
        if (Date.now() > end) throw new Error(`timed out: ${what}; the page reads: ${text().slice(0, 600)}`, { cause: failure });
        await settle();
      }
    },
    find,
    all,
    button,
    dialog: () => find('[role="dialog"]'),
    field(label, within) {
      const found = all('label', within).find((l) => text(l).startsWith(label));
      const id = found?.getAttribute('for');
      const el = (id ? doc.getElementById(id) : null) ?? found?.querySelector('input, select, textarea');
      if (!el) throw new Error(`no field ${label}`);
      return el as HTMLInputElement;
    },
    async click(el) {
      if (!el) throw new Error('nothing to click');
      await act(async () => (el as HTMLElement).click());
      await settle();
    },
    async type(el, value) {
      // React reads the value through the element's own setter
      const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set;
      await act(async () => {
        set?.call(el, value);
        el.dispatchEvent(new win.Event('input', { bubbles: true }) as unknown as Event);
        el.dispatchEvent(new win.Event('change', { bubbles: true }) as unknown as Event);
      });
    },
    async press(key) {
      const target = doc.activeElement ?? doc.body;
      await act(async () => {
        target.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }) as unknown as Event);
      });
      await settle();
    },
    tabStops: () =>
      all('a[href], button, input, select, textarea, [tabindex]').filter(
        (el) => el.getAttribute('tabindex') !== '-1' && !(el as HTMLButtonElement).disabled,
      ),
    text,
    exports,
    fetched,
    bearers,
    async renew(signature) {
      await act(async () => (exports.renewToken as (s: string) => void)(signature));
      await settle();
    },
    async note(event) {
      await act(async () => {
        for (const stream of streams) stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
        await new Promise<void>((r) => wait(r, 5));
      });
    },
    close,
    streams: () => streams.size,
  };
}
