import { defineConfig } from '@playwright/test';

const remoteUrl = process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  use: {
    baseURL: remoteUrl ?? 'http://127.0.0.1:3100',
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: remoteUrl
    ? undefined
    : {
        command:
          'NODE_ENV=production PORT=3100 DATABASE_PATH=./test-results/rooms.sqlite npm start',
        url: 'http://127.0.0.1:3100/health',
        reuseExistingServer: false,
        timeout: 30_000,
      },
});
