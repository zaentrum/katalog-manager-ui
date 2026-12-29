import { defineConfig, devices } from '@playwright/test';

// The browser tests: the app in Chromium (browser/*.spec.ts), built
// (fonts.spec.ts) or as the harness runs it (missing.spec.ts). Each serves
// what it asks for; they need no server and no sign-in service.
// `npm run test:browser`.
export default defineConfig({
  testDir: 'browser',
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { ...devices['Desktop Chrome'] },
});
