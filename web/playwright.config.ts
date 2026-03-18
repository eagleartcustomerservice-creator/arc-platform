import { defineConfig, devices } from '@playwright/test';

/**
 * ARC E2E Test Configuration
 *
 * Tests run against the 5 portals.
 * The webServer config starts production Next servers for deterministic startup.
 *
 * Port map:
 *   :3000  API
 *   :3100  Marketplace
 *   :3200  Artist Portal
 *   :3300  ARC Portal     (verification + licensing)
 *   :3500  Chroma Portal  (digital capture studio)
 *   :3600  Eagle Portal   (fulfillment + production)
 */

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const MARKETPLACE_URL = process.env.MARKETPLACE_URL || 'http://localhost:3100';
const ARTIST_URL = process.env.ARTIST_URL || 'http://localhost:3200';
const ARC_URL = process.env.ARC_URL || 'http://localhost:3300';
const CHROMA_URL = process.env.CHROMA_URL || 'http://localhost:3500';
const EAGLE_URL = process.env.EAGLE_URL || 'http://localhost:3600';

const MARKETPLACE_HEALTH_URL = `${MARKETPLACE_URL}/login`;
const ARTIST_HEALTH_URL = `${ARTIST_URL}/login`;
const ARC_HEALTH_URL = `${ARC_URL}/login`;
const CHROMA_HEALTH_URL = `${CHROMA_URL}/login`;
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

  webServer: [
    {
      command: 'npm run start:market',
      url: MARKETPLACE_HEALTH_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: 'npm run start:artist',
      url: ARTIST_HEALTH_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: 'npm run start:arc',
      url: ARC_HEALTH_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: 'npm run start:chroma',
      url: CHROMA_HEALTH_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: 'npm run start:eagle',
      url: EAGLE_HEALTH_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],

  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    // ── Desktop Chrome ──────────────────────────────────────────────
    {
      name: 'marketplace',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: MARKETPLACE_URL,
        colorScheme: 'dark',
      },
      testMatch: /marketplace\.spec\.ts$/,
    },
    {
      name: 'arc',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: ARC_URL,
        colorScheme: 'dark',
      },
      testMatch: /admin\.spec\.ts$/,
    },
    {
      name: 'artist-portal',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: ARTIST_URL,
        colorScheme: 'dark',
      },
      testMatch: /artist\.spec\.ts$/,
    },
    {
      name: 'chroma',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: CHROMA_URL,
        colorScheme: 'dark',
      },
      testMatch: /chroma\.spec\.ts$/,
    },
    {
      name: 'eagle',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: EAGLE_URL,
        colorScheme: 'dark',
      },
      testMatch: /lab\.spec\.ts$/,
    },

    // ── Mobile Safari ───────────────────────────────────────────────
    {
      name: 'marketplace-mobile',
      use: {
        ...devices['iPhone 14'],
        baseURL: MARKETPLACE_URL,
        colorScheme: 'dark',
      },
      testMatch: /marketplace\.spec\.ts$/,
    },

    // ── Shared / cross-portal tests ─────────────────────────────────
    {
      name: 'shared',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: MARKETPLACE_URL,
        colorScheme: 'dark',
      },
      testMatch: /shared\.spec\.ts$/,
    },
  ],
});
