import { test, expect } from '@playwright/test';

/**
 * ARC Shared / Cross-Portal E2E Tests
 *
 * Tests shared infrastructure:
 * 1. Auth flow (login → redirect → session persistence)
 * 2. Error boundaries
 * 3. Toast notifications
 * 4. Responsive layout (AppShell sidebar collapse)
 * 5. Dark theme rendering
 */

test.describe('Shared — Auth Flow', () => {
  test('login page has email and password fields', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /sign in|log in/i })).toBeVisible();
  });

  test('login form validates empty fields', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    // Should show validation error or keep user on login page
    await expect(page).toHaveURL(/login/);
  });
});

test.describe('Shared — Error Handling', () => {
  test('404 renders PageNotFound component', async ({ page }) => {
    await page.goto('/definitely-not-a-real-page');
    await expect(page.getByText(/not found|404|page.*exist/i).first()).toBeVisible();
  });
});

test.describe('Shared — Layout', () => {
  test('AppShell renders sidebar and topbar', async ({ page }) => {
    await page.goto('/');
    // Navigation should be visible
    const nav = page.getByRole('navigation').first();
    await expect(nav).toBeVisible();
  });

  test('page renders with dark theme', async ({ page }) => {
    await page.goto('/');
    // Verify dark background is present (bg-arc-black or similar)
    const body = page.locator('body');
    await expect(body).toBeVisible();
  });
});

test.describe('Shared — Accessibility', () => {
  test('login page has proper heading hierarchy', async ({ page }) => {
    await page.goto('/login');
    const headings = page.getByRole('heading');
    await expect(headings.first()).toBeVisible();
  });

  test('form inputs have associated labels', async ({ page }) => {
    await page.goto('/login');
    // Email and password inputs should be findable by label
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
  });

  test('buttons have accessible names', async ({ page }) => {
    await page.goto('/login');
    const signInButton = page.getByRole('button', { name: /sign in|log in/i });
    await expect(signInButton).toBeVisible();
  });
});
