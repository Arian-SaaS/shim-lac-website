import { defineConfig, devices } from '@playwright/test';
import { randomUUID } from 'node:crypto';

process.env.LOCAL_TEST_TOKEN ||= randomUUID();
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1, // Tests deliberately reset one isolated D1 database.
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}
  },
  projects: [
    { name: 'api', testMatch: 'api.spec.js' },
    { name: 'desktop', testMatch: 'ui.spec.js', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', testMatch: 'ui.spec.js', use: { ...devices['Pixel 7'] } }
  ],
  webServer: {
    command: 'node scripts/build.mjs && node scripts/dev.mjs --test',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    env: { LOCAL_TEST_TOKEN: process.env.LOCAL_TEST_TOKEN },
    timeout: 60000
  }
});
