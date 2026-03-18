import { test, expect } from '@playwright/test';
import { expectArcThemeLoaded } from './helpers/theme';

/**
 * ARC Artist Portal E2E Tests
 *
 * Critical flows:
 * 1. Login
 * 2. Works list → New work creation
 * 3. Earnings dashboard
 * 4. Production tracker
 * 5. Edition/token management
 */

test.describe('Artist — Login', () => {
  test('loads ARC theme styles', async ({ page }) => {
    await page.goto('/login');
    await expectArcThemeLoaded(page);
  });

  test('renders login form', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /sign in|log in/i })).toBeVisible();
  });
});

test.describe('Artist — Home', () => {
  test('renders dashboard', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Artist — Works', () => {
  test('renders artwork list', async ({ page }) => {
    await page.goto('/works');
    await expect(page.getByRole('heading').first()).toBeVisible();
    // Should have "New Work" button
    await expect(page.getByRole('link', { name: /new work/i }).or(page.getByRole('button', { name: /new work/i }))).toBeVisible();
  });

  test('new work form renders', async ({ page }) => {
    await page.goto('/works/new');
    await expect(page.getByRole('heading').first()).toBeVisible();
    // Should have title input and asset kind select
    await expect(page.locator('input').first()).toBeVisible();
  });
});

test.describe('Artist — Earnings', () => {
  test('renders earnings page', async ({ page }) => {
    await page.goto('/earnings');
    await expect(page.getByText(/earn|royalt|revenue/i).first()).toBeVisible();
  });
});

test.describe('Artist — Production', () => {
  test('renders production tracker', async ({ page }) => {
    await page.goto('/production');
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Artist — Editions', () => {
  test('renders token/edition list', async ({ page }) => {
    await page.goto('/editions');
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Artist — Insights', () => {
  test('renders collector insights', async ({ page }) => {
    await page.goto('/insights');
    await expect(page.getByText(/insight|collector/i).first()).toBeVisible();
  });
});

test.describe('Artist — Support', () => {
  test('renders FAQ section', async ({ page }) => {
    await page.goto('/support');
    await expect(page.getByRole('heading').first()).toBeVisible();
    // FAQ items should be visible
    await expect(page.getByText(/FAQ|frequently/i).first()).toBeVisible();
  });
});

test.describe('Artist — Navigation', () => {
  test('sidebar navigation works', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('navigation')).toBeVisible();
  });

  test('navigates from works to earnings', async ({ page }) => {
    await page.goto('/works');
    await page.getByRole('link', { name: /earning/i }).click();
    await expect(page).toHaveURL(/earnings/);
  });

  test('navigates from works to production', async ({ page }) => {
    await page.goto('/works');
    await page.getByRole('link', { name: /production/i }).click();
    await expect(page).toHaveURL(/production/);
  });

  test('404 page for unknown route', async ({ page }) => {
    await page.goto('/does-not-exist');
    await expect(page.getByText(/not found|404/i).first()).toBeVisible();
  });
});
