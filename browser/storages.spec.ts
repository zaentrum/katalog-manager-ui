// K.C37: the view storages, its dialogs and what a title says of its storage,
// in Chromium at the widths of a phone, a tablet and a computer, with the text
// at 200 % too, and by the keyboard alone. The console runs as the harness runs
// it (its stand-in for katalog-manager, ?mock=storages…, and vite's server with
// the sign-in stubbed), catalog admin and the catalog, on ports of its own.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';

const WIDTHS = [320, 390, 768, 1440];
const running: ChildProcess[] = [];
let admin = '';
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
  const vite = async (base: string) => {
    const port = await freePort();
    await start(['node_modules/vite/bin/vite.js', '--config', 'harness/vite.config.ts'], { MOCK_PORT: mock, HARNESS_PORT: String(port), HARNESS_BASE: base }, /ready in/);
    return `http://localhost:${port}${base}`;
  };
  admin = await vite('/katalog-manage/');
  catalog = await vite('/katalog/');
});

test.afterAll(() => {
  for (const child of running) child.kill();
});

// each load names the stand-in's state: the harness keeps ?mock= in a cookie
async function open(page: Page, address: string, state: string, { width = 1440, large = false } = {}) {
  await page.setViewportSize({ width, height: 800 });
  if (large) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = '200%')));
  await page.goto(`${address}${address.includes('?') ? '&' : '?'}mock=${state}`);
}

// by how much the page, or what scrolls in it, is wider than it should be. On
// a 320 px screen with the text at 200 % the app's heading and a title's tabs
// are wider than the screen on every page: the view is measured by itself
// there, as missing.spec.ts does.
const sideways = (page: Page) =>
  page.evaluate(() => {
    const narrow = innerWidth < 390 && document.documentElement.style.fontSize === '200%';
    const boxes = [document.documentElement, ...document.querySelectorAll(`${narrow ? '' : '.nc-applayout__content, '}.kat__view, .nc-modal, .nc-modal__body`)];
    return Math.max(...boxes.map((box) => box.scrollWidth - box.clientWidth));
  });
// once the columns that fold have folded
const fits = (page: Page) => expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);

const tableOver = (page: Page) =>
  page.locator('.nc-datatable table, table[aria-label="storages"]').first().evaluate((t) => {
    const box = t.closest('.kat__view')!;
    return Math.round(t.getBoundingClientRect().right - box.getBoundingClientRect().right);
  });

// an element that can be brought on screen, whole across
async function reachable(page: Page, what: Locator) {
  await what.scrollIntoViewIfNeeded();
  await expect(what).toBeInViewport({ ratio: 1 });
  const box = (await what.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 0.5);
}

const row = (page: Page, name: string) => page.getByRole('row').filter({ has: page.getByRole('button', { name: `actions for ${name}` }) });
const menuButton = (page: Page, name: string) => page.getByRole('button', { name: `actions for ${name}` });
const dialog = (page: Page) => page.getByRole('dialog');

for (const large of [false, true]) {
  for (const width of WIDTHS) {
    const at = `${width} px${large ? ', text at 200 %' : ''}`;

    test(`K.C37: the view storages fits ${at}, with its menu and add storage`, async ({ page }) => {
      await open(page, `${admin}storages`, 'storages', { width, large });
      await expect(row(page, 'fast')).toBeVisible();
      await expect(row(page, 'media')).toContainText('nearly full');
      await fits(page);
      await expect.poll(() => tableOver(page)).toBeLessThanOrEqual(0);
      await reachable(page, page.getByRole('button', { name: 'add storage' }));
      await menuButton(page, 'media').click();
      await reachable(page, page.getByRole('menuitem', { name: 'edit' }));
    });

    test(`K.C37: a storage that is away fits ${at}, with since when`, async ({ page }) => {
      await open(page, `${admin}storages`, 'storagesaway', { width, large });
      await expect(row(page, 'fast')).toContainText('away');
      await expect(row(page, 'fast').locator('time')).toBeVisible();
      await fits(page);
      await expect.poll(() => tableOver(page)).toBeLessThanOrEqual(0);
    });

    test(`K.C37: the dialogs of the view storages fit ${at}`, async ({ page }) => {
      await open(page, `${admin}storages`, 'storagesbare', { width, large });
      for (const [item, buttons] of [
        ['edit', ['cancel', 'save changes']],
        ['remove', ['cancel', 'remove']],
      ] as const) {
        await menuButton(page, 'fast').click();
        await page.getByRole('menuitem', { name: item }).click();
        await expect(dialog(page)).toBeVisible();
        await fits(page);
        for (const name of buttons) await reachable(page, dialog(page).getByRole('button', { name, exact: true }));
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toHaveCount(0);
      }
      await open(page, `${admin}storages`, 'storages', { width, large });
      await page.getByRole('button', { name: 'add storage' }).click();
      await expect(dialog(page)).toBeVisible();
      await fits(page);
      await reachable(page, dialog(page).getByRole('combobox'));
      for (const name of ['cancel', 'add storage']) await reachable(page, dialog(page).getByRole('button', { name, exact: true }));
    });

    test(`K.C37: a title’s storage and its wait for one fit ${at}`, async ({ page }) => {
      await open(page, `${catalog}item/m001`, 'storages', { width, large });
      await expect(page.locator('[aria-label="overview"]')).toContainText(/storage\s*fast/);
      await fits(page);
      await open(page, `${catalog}item/m001`, 'waitsmount', { width, large });
      await expect(page.locator('.kat__obj-meta [aria-label="waiting"]')).toContainText('fast: not mounted');
      await fits(page);
    });
  }
}

// Tab until the element has the focus: the keyboard reaches it
async function tabTo(page: Page, what: Locator) {
  await expect(what).toBeVisible();
  for (let i = 0; i < 60; i++) {
    if (await what.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab does not reach ${what}`);
}

// a row's menu item, chosen with the keys. The table is one stop of Tab: the
// arrows move between its rows, and Tab goes on into the row that has them.
async function choose(page: Page, name: string, item: string) {
  await expect(menuButton(page, name)).toBeVisible();
  const inRow = () => page.evaluate(() => document.activeElement?.matches('tr[data-nc-item]') ?? false);
  for (let i = 0; i < 60 && !(await inRow()); i++) await page.keyboard.press('Tab');
  expect(await inRow()).toBe(true);
  const here = () => menuButton(page, name).evaluate((button) => button.closest('tr') === document.activeElement);
  for (let i = 0; i < 5 && !(await here()); i++) await page.keyboard.press('ArrowDown');
  expect(await here()).toBe(true);
  await tabTo(page, menuButton(page, name));
  await page.keyboard.press('Enter');
  const entry = page.getByRole('menuitem', { name: item });
  await expect(entry).toBeVisible();
  for (let i = 0; i < 5; i++) {
    if (await entry.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(entry).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
}

// The three changes, last: the stand-in keeps what they do.
test('K.C37: edit, by the keyboard alone', async ({ page }) => {
  await open(page, `${admin}storages`, 'storages');
  await choose(page, 'fast', 'edit');
  const leaves = dialog(page).getByRole('textbox', { name: /leaves free/ });
  await tabTo(page, leaves);
  // what a number field would read as 25 stays as typed, and is not sent
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('2,5');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toContainText('a whole number from 1 to 50');
  await expect(leaves).toHaveValue('2,5');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('9');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Storage saved')).toBeVisible();
  await expect(row(page, 'fast')).toContainText(/9\s*%/);
  // the focus comes back to the menu it was opened from
  await expect(menuButton(page, 'fast')).toBeFocused();
});

test('K.C37: add storage, by the keyboard alone', async ({ page }) => {
  await open(page, `${admin}storages`, 'storages');
  await tabTo(page, page.getByRole('button', { name: 'add storage' }));
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await tabTo(page, dialog(page).getByRole('button', { name: 'add storage', exact: true }));
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Storage added')).toBeVisible();
  await expect(row(page, 'archive')).toBeVisible();
  // that was the last free volume: its button is gone, the new row's menu has
  // the focus
  await expect(page.getByRole('button', { name: 'add storage' })).toHaveCount(0);
  await expect(menuButton(page, 'archive')).toBeFocused();
});

test('K.C37: remove storage, by the keyboard alone', async ({ page }) => {
  await open(page, `${admin}storages`, 'storagesbare');
  await choose(page, 'fast', 'remove');
  await tabTo(page, dialog(page).getByRole('button', { name: 'remove', exact: true }));
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Storage removed')).toBeVisible();
  await expect(menuButton(page, 'fast')).toHaveCount(0);
});
