// K.C41: the missing episodes in Chromium, at the widths of a phone, a tablet
// and two computers, and with the text at 200 %: the view series as a table and
// as posters, a series' page and the view missing. The console runs as the
// harness runs it (its stand-in for katalog-manager, ?mock=gaps and gapsbig,
// and vite's server with the sign-in stubbed), on ports of its own.
import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';

const WIDTHS = [360, 390, 768, 1280, 1440];
const running: ChildProcess[] = [];
let origin = '';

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
  origin = `http://localhost:${port}`;
});

test.afterAll(() => {
  for (const child of running) child.kill();
});

// the address, with the stand-in's state: the harness keeps ?mock= in a cookie
// at every load, so each load names it
const address = (path: string, state: string) => `${origin}/katalog/${path}${path.includes('?') ? '&' : '?'}mock=${state}`;

async function open(page: Page, path: string, { width = 1280, state = 'gaps', large = false, posters = false } = {}) {
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript(
    ([big, layout]) => {
      localStorage.setItem('katalog.layout.series', layout ? 'posters' : 'table');
      if (big) document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = '200%'));
    },
    [large, posters] as const,
  );
  await page.goto(address(path, state));
}

// by how much the page, or what scrolls in it, is wider than it should be. A
// phone's list view with the text at 200 % is measured by itself (view): the
// app's own heading above it is wider than a 360 px screen there.
const sideways = (page: Page, view = false) =>
  page.evaluate((alone) => {
    const content = document.querySelector('.nc-applayout__content')!;
    const box = alone ? document.querySelector('.kat__view')! : content;
    return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, box.scrollWidth - box.clientWidth);
  }, view);
// once the columns that fold have folded
const fits = (page: Page, view = false) => expect.poll(() => sideways(page, view)).toBeLessThanOrEqual(0);

// the words of the elements that stand on more than one line
const brokenWords = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const broken: string[] = [];
    for (const el of document.querySelectorAll(sel)) {
      const text = el.firstChild as Text;
      for (const word of text.data.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        if (range.getClientRects().length > 1) broken.push(word[0]);
      }
    }
    return broken;
  }, selector);

const headers = (page: Page) => page.locator('.kat__listbox thead th').allInnerTexts().then((all) => all.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean));

for (const large of [false, true]) {
  for (const width of WIDTHS) {
    const at = `${width} px${large ? ', text at 200 %' : ''}`;

    test(`K.C41: the view series with its column missing fits ${at}, its titles whole words`, async ({ page }) => {
      await open(page, 'series?sort=title', { width, large });
      const pellam = page.locator('.kat__listbox tbody a', { hasText: 'Pellam Bay' });
      await expect(pellam).toBeVisible();
      await fits(page, large);
      expect(await brokenWords(page, '.kat__listbox tbody a')).toEqual([]);
      // all eleven columns at 1280 and wider, at the text's normal size
      if (!large && width >= 1280) await expect.poll(() => headers(page)).toEqual(['title', 'year', 'seasons', 'episodes', 'missing', 'ready', 'files gone', 'size', 'match', 'status', 'added']);
      // the number stands in its column, or under the title once that folded
      const row = page.locator('.kat__listbox tbody tr', { has: page.locator('a', { hasText: 'Pellam Bay' }) });
      const at = (await headers(page)).indexOf('missing');
      if (at < 0) await expect(row).toContainText(/missing\s*12/);
      else await expect(row.locator('th, td').nth(at)).toHaveText('12');
    });

    test(`K.C41: the posters’ marks fit ${at}`, async ({ page }) => {
      await open(page, 'series?sort=title', { width, large, posters: true });
      const card = page.getByRole('link', { name: 'Pellam Bay, 2019, missing 12' });
      await expect(card).toBeVisible();
      await expect(card.getByText('missing 12')).toBeVisible();
      await fits(page, large);
      // every mark within its poster
      const out = await page.locator('.kat__card-mark .nc-status').evaluateAll((marks) =>
        marks.filter((m) => m.getBoundingClientRect().right > m.closest('.kat__card-frame')!.getBoundingClientRect().right + 0.5).map((m) => m.textContent),
      );
      expect(out).toEqual([]);
    });

    test(`K.C41: a series’ page with episodes missing fits ${at}`, async ({ page }) => {
      await open(page, 'item/g1', { width, large });
      await expect(page.locator('.kat__episode--absent').first()).toBeVisible();
      await page.getByRole('button', { name: 'expand all' }).click();
      await expect(page.locator('.kat__episode')).toHaveCount(26);
      await expect(page.locator('.kat__facts-row')).toContainText('27 Dec 2026');
      await fits(page);
      // a row that isn't there says its number, its state and its day
      await expect(page.locator('[data-season="3"] .kat__episode--absent').first()).toContainText(/3.*The Chart Room.*6 Dec 2026.*missing/s);
      const frame = page.locator('.kat__episode-picture--absent').first();
      await expect(frame).toHaveCSS('border-top-style', 'dashed');
      expect((await frame.boundingBox())!.width).toBeGreaterThan(50);
    });

    test(`K.C41: the view missing fits ${at}`, async ({ page }) => {
      await open(page, 'missing', { width, large });
      await expect(page.locator('.kat__listbox tbody a').first()).toHaveText('Pellam Bay');
      await expect(page.locator('.kat__unknown')).toHaveText('series unknown 2');
      await fits(page, large);
      // and the table does not scroll in its own box
      await expect.poll(() => page.locator('.kat__listbox table').evaluate((t) => t.getBoundingClientRect().width - t.closest('.kat__listbox')!.getBoundingClientRect().width)).toBeLessThanOrEqual(0);
      expect(await brokenWords(page, '.kat__listbox tbody a')).toEqual([]);
      // the series and the episode's place never fold; title and aired do in a
      // box of 480 px or less, as the design system counts it at the text's size
      const box = (await page.locator('.kat__listbox').boundingBox())!.width / (large ? 2 : 1);
      await expect.poll(() => headers(page)).toEqual(box <= 480 ? ['series', 'episode'] : ['series', 'episode', 'title', 'aired']);
      await expect(page.locator('.kat__listbox tbody tr').first()).toContainText('S03E06');
      await expect(page.locator('.kat__listbox tbody tr').first()).toContainText('The Sluice Gate');
    });
  }
}

test('K.C41: a row that is no link takes no focus: Tab goes from episode to episode that is there', async ({ page }) => {
  await open(page, 'item/g1');
  await expect(page.locator('.kat__episode--absent').first()).toBeVisible();
  await page.locator('[data-season="3"] .kat__season-button').focus();
  const reached: string[] = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    reached.push(await page.evaluate(() => document.activeElement?.querySelector('.kat__episode-title')?.textContent ?? 'past the season'));
  }
  expect(reached).toEqual(['Return Crossing', 'The Pilot’s House', 'Fog Signal', 'Under the Pier', 'past the season']);
});

test('K.C41: the view missing leads to the series with the season open, and series unknown to the filtered list', async ({ page }) => {
  await open(page, 'missing?sort=series');
  await page.locator('.kat__listbox tbody a', { hasText: 'Pellam Bay' }).first().click();
  await expect(page.locator('[data-season="1"] .kat__season-button')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-season="1"] .kat__episode--absent').first()).toBeInViewport();
  await page.goBack();
  await page.getByRole('link', { name: 'series unknown 2' }).click();
  await expect(page).toHaveURL(/\/katalog\/series\?gaps=unknown$/);
  await expect(page.locator('.kat__listbox tbody a')).toHaveText(['Quillfeather', 'Tin Orchard']);
});

for (const width of [360, 1280]) {
  test(`K.C41: a title of one very long word, 1,000 episodes and 40 seasons fit ${width} px`, async ({ page }) => {
    await open(page, 'series?sort=title', { width, state: 'gapsbig' });
    await expect(page.locator('.kat__listbox tbody a', { hasText: 'Unbroken' })).toBeVisible();
    await fits(page);
    await page.goto(address('item/b1', 'gapsbig'));
    await expect(page.locator('.kat__episode')).toHaveCount(1000);
    await expect(page.locator('.kat__season-facts').first()).toContainText('500 of 1,000');
    await fits(page);
    await page.goto(address('item/b2', 'gapsbig'));
    await expect(page.locator('.kat__season')).toHaveCount(40);
    await page.getByRole('button', { name: 'expand all' }).click();
    await fits(page);
    await page.goto(address('item/b3?season=1', 'gapsbig'));
    await expect(page.locator('.kat__episode--absent').first()).toBeVisible();
    await fits(page);
    await page.goto(address('missing?q=unbroken', 'gapsbig'));
    await expect(page.locator('.kat__listbox tbody a').first()).toBeVisible();
    await fits(page);
  });
}
