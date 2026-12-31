// K.C51: matches to check in needs attention, and the choice wrong of match by
// hand, in Chromium at the widths of a phone, a tablet and a computer, with the
// text at 200 % too, by the keyboard alone, and with axe. Catalog admin runs as
// the harness runs it (harness/matches.mjs, harness/checks.mjs), on ports of its
// own.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';

const WIDTHS = [320, 390, 768, 1440];
const running: ChildProcess[] = [];
let admin = '';

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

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

/** A harness of its own: catalog admin on a stand-in as it starts. */
async function serve(): Promise<string> {
  const mock = (await start(['harness/mock-server.mjs'], { MOCK_PORT: '0' }, /localhost:(\d+)/))[1];
  const port = await freePort();
  await start(['node_modules/vite/bin/vite.js', '--config', 'harness/vite.config.ts'], { MOCK_PORT: mock, HARNESS_PORT: String(port), HARNESS_BASE: '/katalog-manage/' }, /ready in/);
  return `http://localhost:${port}/katalog-manage/`;
}

// shared by the tests that change nothing; the stand-in keeps what is done
test.beforeAll(async () => {
  admin = await serve();
});

test.afterAll(() => {
  for (const child of running) child.kill();
});

async function open(page: Page, { width = 1440, large = false, state = '' } = {}) {
  await page.setViewportSize({ width, height: 800 });
  if (large) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = '200%')));
  // the harness hands ?mock= to the stand-in
  await page.goto(`${admin}attention${state ? `?mock=${state}` : ''}`);
}

const rows = (page: Page) => page.locator('.kat__check');
const go = (page: Page, i: number) => rows(page).nth(i).getByRole('button', { name: 'match by hand' });
const dialog = (page: Page) => page.getByRole('dialog');
// one of the choices of "wrong": the footer has a button "match" too
const choice = (page: Page, name: string) => dialog(page).locator('.kat__wrong-choice').filter({ hasText: new RegExp(`^${name}$`) });

const sideways = (page: Page, boxes: string) =>
  page.evaluate((selector) => Math.max(...[...document.querySelectorAll(selector)].map((box) => box.scrollWidth - box.clientWidth)), boxes);
const DIALOG = '.nc-modal, .nc-modal__dialog, .nc-modal__body, .nc-modal__footer';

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
    test(`matches to check and wrong at ${width}px${large ? ', text at 200 %' : ''}: nothing scrolls sideways and all can be reached`, async ({ page }) => {
      await open(page, { width, large, state: 'viewers' });
      await expect(rows(page)).toHaveCount(4);
      // the list and its rows, and the page itself; the two parts above the
      // list have tables of their own
      expect(await sideways(page, 'html, .kat__checks, .kat__check')).toBeLessThanOrEqual(0);
      for (let i = 0; i < 4; i += 1) {
        await reachable(page, rows(page).nth(i).getByRole('link'));
        await reachable(page, go(page, i));
      }
      // the title whose match is wrong, among the four the one with three signs
      await rows(page).filter({ hasText: 'Harbour Lights' }).getByRole('button', { name: 'match by hand' }).click();
      await expect(choice(page, 'match')).toBeVisible();
      for (const name of ['file', 'part', 'nothing']) await reachable(page, choice(page, name).first());
      await choice(page, 'file').click();
      await expect(dialog(page).getByText('missing again')).toBeVisible();
      expect(await sideways(page, DIALOG)).toBeLessThanOrEqual(0);
      await reachable(page, dialog(page).getByRole('button', { name: 'remove file' }));
      await reachable(page, dialog(page).getByRole('button', { name: 'cancel' }));
      await dialog(page).getByRole('button', { name: 'remove file' }).click();
      await expect(dialog(page).getByRole('checkbox').first()).toBeChecked();
      expect(await sideways(page, DIALOG)).toBeLessThanOrEqual(0);
      await reachable(page, dialog(page).getByRole('button', { name: 'delete + files' }));
    });
  }
}

test('the list, the choice wrong, an episode’s dialog and remove file pass axe', async ({ page }) => {
  await open(page, { state: 'viewers' });
  await expect(rows(page)).toHaveCount(4);
  // the part of the list, its heading with it
  await axe(page, '.kat__attention-part:has(.kat__checks)');
  await rows(page).filter({ hasText: 'S01E04' }).getByRole('button', { name: 'match by hand' }).click();
  await expect(choice(page, 'series')).toBeVisible();
  await axe(page, '[role="dialog"]');
  await page.keyboard.press('Escape');
  await rows(page).filter({ hasText: 'Harbour Lights' }).getByRole('button', { name: 'match by hand' }).click();
  await choice(page, 'part').click();
  await axe(page, '[role="dialog"]');
  await choice(page, 'file').click();
  await axe(page, '[role="dialog"]');
  await dialog(page).getByRole('button', { name: 'remove file' }).click();
  await expect(dialog(page).getByRole('checkbox').first()).toBeChecked();
  await axe(page, '[role="dialog"]');
});

test('by the keyboard alone: a row’s dialog, part, save, cancel; the focus on the row that took its place', async ({ page }) => {
  admin = await serve();
  await open(page);
  await expect(rows(page)).toHaveCount(3);
  await go(page, 1).focus();
  await page.keyboard.press('Enter');
  await expect(choice(page, 'part')).toBeVisible();
  const tabTo = async (what: Locator) => {
    for (let i = 0; i < 25; i += 1) {
      if (await what.evaluate((el) => el === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    await expect(what).toBeFocused();
  };
  await tabTo(choice(page, 'part'));
  await page.keyboard.press('Space');
  await expect(choice(page, 'part')).toHaveAttribute('aria-pressed', 'true');
  await tabTo(dialog(page).getByRole('button', { name: 'save' }));
  await page.keyboard.press('Enter');
  // the dialog stays with its answer while the list behind it is read again
  await expect(dialog(page).getByText('answered')).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await tabTo(dialog(page).getByRole('button', { name: 'cancel' }));
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(go(page, 1)).toBeFocused();
});

test('by mouse alone: matched from a row, and the dialog of a row cancelled gives the focus back', async ({ page }) => {
  admin = await serve();
  await open(page);
  await expect(rows(page)).toHaveCount(3);
  await go(page, 0).click();
  await dialog(page).getByRole('button', { name: 'cancel' }).click();
  await expect(go(page, 0)).toBeFocused();
  await go(page, 0).click();
  await choice(page, 'file').click();
  await dialog(page).getByRole('button', { name: 'remove file' }).click();
  await dialog(page).getByRole('button', { name: 'cancel' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(go(page, 0)).toBeFocused();
  await go(page, 0).click();
  await dialog(page).getByRole('button', { name: 'match', exact: true }).last().click();
  await expect(rows(page)).toHaveCount(2);
  await expect(go(page, 0)).toBeFocused();
});
