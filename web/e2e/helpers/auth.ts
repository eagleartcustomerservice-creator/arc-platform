import { type Page, type BrowserContext } from '@playwright/test';

/**
 * ARC E2E Auth Helpers
 *
 * Shared utilities for authenticating across portals.
 */

const API_URL = process.env.BASE_URL || 'http://localhost:3000';

export interface TestUser {
  email: string;
  password: string;
  role: 'admin' | 'artist' | 'lab_operator' | 'collector';
}

export const TEST_USERS: Record<string, TestUser> = {
  admin: { email: 'admin@arc-platform.test', password: 'admin-test-pass-2025', role: 'admin' },
  artist: { email: 'artist@arc-platform.test', password: 'artist-test-pass-2025', role: 'artist' },
  lab: { email: 'lab@arc-platform.test', password: 'lab-test-pass-2025', role: 'lab_operator' },
  collector: { email: 'collector@arc-platform.test', password: 'collector-test-pass-2025', role: 'collector' },
};

/**
 * Login via the portal UI login form.
 */
export async function loginViaUI(page: Page, user: TestUser) {
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByLabel(/password/i).fill(user.password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  // Wait for navigation away from login
  await page.waitForURL((url) => !url.pathname.includes('login'), { timeout: 10_000 });
}

/**
 * Login via API and inject token into localStorage.
 * Faster than UI login for tests that don't test the login flow itself.
 */
export async function loginViaAPI(page: Page, user: TestUser) {
  const response = await page.request.post(`${API_URL}/auth/token`, {
    data: { email: user.email, password: user.password },
  });

  if (!response.ok()) {
    throw new Error(`API login failed: ${response.status()} ${await response.text()}`);
  }

  const { token } = await response.json();

  // Inject token into localStorage (portals read from arc_token)
  await page.addInitScript((t: string) => {
    localStorage.setItem('arc_token', t);
  }, token);
}

/**
 * Create an authenticated browser context with saved storage state.
 */
export async function createAuthContext(
  browser: import('@playwright/test').Browser,
  user: TestUser,
  baseURL: string,
): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();

  await page.goto('/login');
  await loginViaUI(page, user);
  await page.close();

  return context;
}
