// K.C38: moves between storages in Chromium — the view storages with its table
// moves, its dialog's plan and a title's move — at the widths of a phone, a
// tablet and a computer, with the text at 200 % too, and by the keyboard alone.
// The console runs as the harness runs it (?mock=moves…), as
// storages.spec.ts does.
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
// there, as storages.spec.ts does.
const sideways = (page: Page) =>
  page.evaluate(() => {
    const narrow = innerWidth < 390 && document.documentElement.style.fontSize === '200%';
    const boxes = [document.documentElement, ...document.querySelectorAll(`${narrow ? '' : '.nc-applayout__content, '}.kat__view, .kat__moves, .nc-modal, .nc-modal__body`)];
    return Math.max(...boxes.map((box) => box.scrollWidth - box.clientWidth));
  });
// by how much a table reaches past its view
const over = (page: Page, label: string) =>
  page.locator(`table[aria-label="${label}"]`).evaluate((t) => Math.round(t.getBoundingClientRect().right - t.closest('.kat__view')!.getBoundingClientRect().right));
// once the columns that fold have folded
async function fits(page: Page, ...tables: string[]) {
  await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
  for (const label of tables) await expect.poll(() => over(page, label), { message: `the table ${label}` }).toBeLessThanOrEqual(0);
}

// an element that can be brought on screen, whole across
async function reachable(page: Page, what: Locator) {
  await what.scrollIntoViewIfNeeded();
  await expect(what).toBeInViewport({ ratio: 1 });
  const box = (await what.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 0.5);
}

const menuButton = (page: Page, name: string) => page.getByRole('button', { name: `actions for ${name}`, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const moves = (page: Page) => page.locator('section[aria-label="moves"]');
const overview = (page: Page) => page.locator('[aria-label="overview"]');
const head = (page: Page) => page.locator('.kat__obj-meta [aria-label="moves"]');
const moveButton = (page: Page) => overview(page).getByRole('button', { name: 'move', exact: true });
const loaded = (page: Page) => expect(menuButton(page, 'Harrow Fen')).toBeVisible();

for (const large of [false, true]) {
  for (const width of WIDTHS) {
    const at = `${width} px${large ? ', text at 200 %' : ''}`;

    test(`K.C38: the view storages with its moves fits ${at}, with filters, links and a menu`, async ({ page }) => {
      await open(page, `${admin}storages`, 'moves', { width, large });
      await loaded(page);
      await expect(moves(page)).toContainText('versions/91ab44d2-7c0e-4f5a-9b1d-6e2a8c3f0d17/original.mkv');
      await fits(page, 'storages', 'moves');
      // on a phone the filters stand behind their button
      const folded = moves(page).getByRole('search').getByRole('button', { name: /^filters/i });
      if (await folded.count()) await folded.click();
      for (const name of ['storage', 'state']) await reachable(page, moves(page).getByRole('combobox', { name: new RegExp(`^${name}`) }));
      await fits(page, 'storages', 'moves');
      await reachable(page, page.getByRole('link', { name: 'fast to go 14' }));
      await reachable(page, page.getByRole('link', { name: 'fast not moved 2' }));
      await menuButton(page, 'North of the Weir').click();
      await reachable(page, page.getByRole('menuitem', { name: 'end move' }));
    });

    test(`K.C38: the dialog edit with what would go fits ${at}`, async ({ page }) => {
      await open(page, `${admin}storages`, 'moves', { width, large });
      await loaded(page);
      await menuButton(page, 'large').click();
      await page.getByRole('menuitem', { name: 'edit' }).click();
      await dialog(page).getByRole('combobox', { name: /finished titles/ }).selectOption('media');
      await expect(dialog(page).locator('[aria-label="finished titles"]')).toContainText(/fits\s*no/);
      await fits(page);
      for (const name of ['cancel', 'save changes']) await reachable(page, dialog(page).getByRole('button', { name, exact: true }));
      await reachable(page, dialog(page).locator('[aria-label="finished titles"] .kat__warn'));
    });

    test(`K.C38: a title’s move fits ${at}: the button, the dialog, the head`, async ({ page }) => {
      await open(page, `${catalog}item/s1`, 'moves', { width, large });
      await reachable(page, moveButton(page));
      await fits(page);
      await moveButton(page).click();
      await expect(dialog(page)).toContainText(/episodes\s*8/);
      await fits(page);
      await reachable(page, dialog(page).getByRole('combobox'));
      for (const name of ['cancel', 'move title']) await reachable(page, dialog(page).getByRole('button', { name, exact: true }));
      await open(page, `${catalog}item/m002`, 'moves', { width, large });
      await expect(head(page)).toContainText(/moves to\s*media/);
      await expect(moveButton(page)).toBeDisabled();
      await reachable(page, head(page));
      await fits(page);
    });
  }
}

// every width between: the columns fold before a table is wider than its view
for (const large of [false, true]) {
  test(`K.C38: no width between a phone’s and a computer’s scrolls sideways${large ? ', text at 200 %' : ''}`, async ({ page }) => {
    await open(page, `${admin}storages`, 'moves', { width: 1440, large });
    await loaded(page);
    for (let width = 1440; width >= 320; width -= 40) {
      await page.setViewportSize({ width, height: 800 });
      await test.step(`${width} px`, () => fits(page, 'storages', 'moves'));
    }
  });
}

// Tab until the element has the focus: the keyboard reaches it
async function tabTo(page: Page, what: Locator) {
  await expect(what).toBeVisible();
  for (let i = 0; i < 80; i++) {
    if (await what.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab does not reach ${what}`);
}

// a row's menu item, chosen with the keys. A table is one stop of Tab: the
// arrows move between its rows, and Tab goes on into the row that has them.
async function choose(page: Page, table: string, name: string, item: string) {
  await expect(menuButton(page, name)).toBeVisible();
  const inRow = () => page.evaluate((label) => document.activeElement?.matches(`table[aria-label="${label}"] tr[data-nc-item]`) ?? false, table);
  for (let i = 0; i < 80 && !(await inRow()); i++) await page.keyboard.press('Tab');
  expect(await inRow()).toBe(true);
  const here = () => menuButton(page, name).evaluate((button) => button.closest('tr') === document.activeElement);
  for (let i = 0; i < 12 && !(await here()); i++) await page.keyboard.press('ArrowDown');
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
}

test('K.C38: a number that sets the filters, by the keyboard alone', async ({ page }) => {
  await open(page, `${admin}storages`, 'moves');
  await loaded(page);
  await tabTo(page, page.locator('table[aria-label="storages"] tr[data-nc-item]').first());
  await page.keyboard.press('ArrowDown');
  await tabTo(page, page.getByRole('link', { name: 'fast not moved 2' }));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/storage=fast&state=stays/);
  await expect(moves(page).getByRole('combobox', { name: /^state/ })).toHaveValue('stays');
  // the table is brought into view, its heading has the focus
  await expect(moves(page).getByRole('heading', { name: 'moves' })).toBeInViewport();
  await expect(menuButton(page, 'Vellmar Station')).toHaveCount(0);
  await expect(menuButton(page, 'Harrow Fen')).toBeVisible();
});

// The changes, last: the stand-in keeps what they do.
test('K.C38: end move, by the keyboard alone', async ({ page }) => {
  await open(page, `${admin}storages`, 'moves');
  await loaded(page);
  await choose(page, 'moves', 'Salt and Cinder', 'end move');
  await expect(page.getByText('Move ended')).toBeVisible();
  await expect(menuButton(page, 'Salt and Cinder')).toHaveCount(0);
  // the focus stays in the table
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('section[aria-label="moves"]'))).toBe(true);
});

test('K.C38: finished titles in the dialog edit, by the keyboard alone', async ({ page }) => {
  await open(page, `${admin}storages`, 'moves');
  await loaded(page);
  await choose(page, 'storages', 'fast', 'edit');
  const to = dialog(page).getByRole('combobox', { name: /finished titles/ });
  await tabTo(page, to);
  await page.keyboard.type('l');
  await expect(to).toHaveValue('large');
  await expect(dialog(page).locator('[aria-label="finished titles"]')).toContainText(/fits\s*yes/);
  await tabTo(page, dialog(page).getByRole('button', { name: 'save changes' }));
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Storage saved')).toBeVisible();
  await expect(menuButton(page, 'fast')).toBeFocused();
});

test('K.C38: move a title, by the keyboard alone', async ({ page }) => {
  await open(page, `${catalog}item/m001`, 'moves');
  await tabTo(page, moveButton(page));
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  const storage = dialog(page).getByRole('combobox');
  // once the storages are asked
  await expect(storage).toHaveValue('media');
  await tabTo(page, storage);
  await page.keyboard.type('l');
  await expect(storage).toHaveValue('large');
  // closed until the plan of the new choice is said: Tab passes it till then
  const order = dialog(page).getByRole('button', { name: 'move title', exact: true });
  await expect(order).toBeEnabled();
  await tabTo(page, order);
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Move added')).toBeVisible();
  await expect(head(page)).toContainText(/moves to\s*large/);
  await expect(moveButton(page)).toBeDisabled();
  // the button is closed: the focus is on what says so
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent ?? '')).toContain('moves to');
});
