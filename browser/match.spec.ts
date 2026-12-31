// K.C9: match by hand, describe by hand and the banner of a title that is not
// matched, in Chromium at the widths of a phone, a tablet and a computer, with
// the text at 200 % too, by the keyboard alone and by the mouse alone, and with
// axe. The console runs as the harness runs it (its stand-in for
// katalog-manager, harness/matches.mjs, and vite's server with the sign-in
// stubbed), on ports of its own.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';

const WIDTHS = [320, 390, 768, 1440];
const running: ChildProcess[] = [];
let catalog = '';

// a port no one listens on
const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

// a process of the harness, once it says it listens
function start(args: string[], env: Record<string, string>, ready: RegExp): Promise<RegExpExecArray> {
  const child = spawn(process.execPath, args, { env: { ...process.env, FORCE_COLOR: '0', ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  running.push(child);
  return new Promise((resolve, reject) => {
    let out = '';
    child.stdout!.on('data', (d: Buffer) => {
      out += String(d);
      const m = ready.exec(out);
      if (m) resolve(m);
    });
    child.on('exit', (code) => reject(new Error(`${args[0]} ended: ${code}`)));
  });
}

test.beforeAll(async () => {
  const mock = (await start(['harness/mock-server.mjs'], { MOCK_PORT: '0' }, /localhost:(\d+)/))[1];
  const port = await freePort();
  await start(['node_modules/vite/bin/vite.js', '--config', 'harness/vite.config.ts'], { MOCK_PORT: mock, HARNESS_PORT: String(port), HARNESS_BASE: '/katalog/' }, /ready in/);
  catalog = `http://localhost:${port}/katalog/`;
});

test.afterAll(() => {
  for (const child of running) child.kill();
});

async function open(page: Page, address: string, { width = 1440, large = false } = {}) {
  await page.setViewportSize({ width, height: 800 });
  if (large) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = '200%')));
  await page.goto(`${catalog}${address}`);
}

const head = (page: Page) => page.getByRole('button', { name: 'match by hand' }).first();
const dialog = (page: Page) => page.getByRole('dialog');
const cands = (page: Page) => dialog(page).locator('.kat__cand');
// the footer's: "match" is one of the choices of "wrong" too
const matchButton = (page: Page) => dialog(page).locator('.nc-modal__footer').getByRole('button', { name: 'match', exact: true });

// by how much the dialog, or what scrolls in it, is wider than it should be
const sideways = (page: Page, boxes: string) =>
  page.evaluate((selector) => Math.max(...[...document.querySelectorAll(selector)].map((box) => box.scrollWidth - box.clientWidth)), boxes);
const DIALOG = '.nc-modal, .nc-modal__dialog, .nc-modal__body, .nc-modal__footer';

// an element that can be brought on screen, whole across
async function reachable(page: Page, what: Locator) {
  // to the middle: one half under the footer counts as visible enough otherwise
  await what.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  await expect(what).toBeInViewport({ ratio: 0.99 });
  const box = (await what.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 0.5);
}

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
async function axe(page: Page, selector: string) {
  await page.addScriptTag({ path: AXE });
  const found = await page.evaluate(async (at) => {
    const { run } = (window as unknown as { axe: { run: (context: string) => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } }).axe;
    return (await run(at)).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 160)).join(' | ')}`);
  }, selector);
  expect(found).toEqual([]);
}

for (const width of WIDTHS) {
  for (const large of [false, true]) {
    test(`the dialog at ${width}px${large ? ', text at 200 %' : ''}: nothing scrolls sideways and all can be reached`, async ({ page }) => {
      await open(page, 'item/h1', { width, large });
      await head(page).click();
      await expect(cands(page)).toHaveCount(3);
      expect(await sideways(page, DIALOG)).toBeLessThanOrEqual(0);
      for (const what of [
        dialog(page).getByRole('columnheader', { name: 'movie' }),
        dialog(page).getByLabel('title or id'),
        dialog(page).getByLabel('year'),
        dialog(page).getByRole('button', { name: 'search' }),
        dialog(page).getByRole('button', { name: 'The Night Line (1998)' }),
        dialog(page).getByRole('link', { name: 'in library' }),
        dialog(page).getByRole('button', { name: 'cancel' }),
        matchButton(page),
      ]) {
        await reachable(page, what);
      }
      // on a phone it fills the window
      if (width < 600) {
        const box = (await dialog(page).boundingBox())!;
        expect(box.x).toBe(0);
        expect(box.width).toBe(width);
        expect(box.height).toBe(800);
      }
    });
  }
}

test('the dialog, its banners and the banner of a title that is not matched pass axe', async ({ page }) => {
  await open(page, 'item/h1');
  await head(page).click();
  await expect(cands(page)).toHaveCount(3);
  await axe(page, '[role="dialog"]');
  // the stand-in's address is /api, outside the console's own path
  const url = new URL('/', catalog).href;
  await page.context().addCookies([{ name: 'mock-fail', value: 'identify=changed', url }]);
  await matchButton(page).click();
  await expect(dialog(page).getByText('match changed')).toBeVisible();
  await axe(page, '[role="dialog"]');
  await page.context().addCookies([{ name: 'mock-fail', value: 'matchCandidates=nokey', url }]);
  await dialog(page).getByRole('button', { name: 'reload' }).click();
  await expect(dialog(page).getByText('key not set')).toBeVisible();
  await axe(page, '[role="dialog"]');
  await page.context().clearCookies();
  await page.goto(`${catalog}item/h3`);
  await expect(page.locator('.kat__match-banner')).toBeVisible();
  await axe(page, '.kat__match-banner');
  await page.getByRole('button', { name: 'describe by hand' }).click();
  await expect(dialog(page).locator('[data-field="title"] input')).toBeFocused();
  await axe(page, '[role="dialog"]');
});

test('by the keyboard alone: open, search, choose, match; Escape gives the focus back', async ({ page }) => {
  await open(page, 'item/h1');
  await head(page).focus();
  await page.keyboard.press('Enter');
  await expect(cands(page)).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(head(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cands(page)).toHaveCount(3);
  // Tab reaches the search, the matches and the buttons, and stays in the dialog
  const tabTo = async (what: Locator) => {
    for (let i = 0; i < 20; i += 1) {
      if (await what.evaluate((el) => el === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    await expect(what).toBeFocused();
  };
  await tabTo(dialog(page).getByLabel('title or id'));
  await page.keyboard.type('night');
  await page.keyboard.press('Enter');
  await expect(cands(page)).toHaveCount(2);
  const other = dialog(page).getByRole('button', { name: 'Night Line to Ostrow (1997)' });
  await tabTo(other);
  await page.keyboard.press('Space');
  await expect(other).toHaveAttribute('aria-pressed', 'true');
  await tabTo(dialog(page).getByRole('link', { name: 'in library' }));
  await tabTo(matchButton(page));
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Night Line to Ostrow');
  await expect(head(page)).toBeFocused();
});

test('by the mouse alone: a press anywhere on a match chooses it, but on its link', async ({ page, context }) => {
  await open(page, 'item/h2');
  await head(page).click();
  await expect(cands(page)).toHaveCount(3);
  const second = cands(page).nth(1);
  const box = (await second.boundingBox())!;
  // on the picture, left of its title
  await page.mouse.click(box.x + 20, box.y + box.height / 2);
  await expect(second.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  const third = cands(page).nth(2);
  await third.getByText('141 min').click();
  await expect(third.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  const tab = context.waitForEvent('page');
  await second.getByRole('link', { name: 'in library' }).click();
  await (await tab).close();
  await expect(third.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
});
