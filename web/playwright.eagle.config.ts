import { defineConfig, devices } from '@playwright/test';

const EAGLE_URL = process.env.EAGLE_URL || 'http://localhost:3600';
const EAGLE_HEALTH_URL = `${EAGLE_URL}/login`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['html', { open: 'never' }],
    ['list'],
  ],
  timeout: 30_000,
  expect: {
    timeout: 5_000,
  },
  webServer: {
    command: 'npm run dev:eagle',
    url: EAGLE_HEALTH_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    baseURL: EAGLE_URL,
    colorScheme: 'dark',
  },
  projects: [
    {
      name: 'eagle',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: EAGLE_URL,
        colorScheme: 'dark',
      },
      testMatch: /lab\.spec\.ts$/,
    },
  ],
});
