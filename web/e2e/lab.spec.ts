import { test, expect } from '@playwright/test';
import { expectArcThemeLoaded } from './helpers/theme';

test.describe('Eagle — Login', () => {
  test('loads ARC theme styles', async ({ page }) => {
    await page.goto('/login');
    await expectArcThemeLoaded(page);
  });

  test('renders login form', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('input[autocomplete="username"]')).toBeVisible();
    await expect(page.locator('input[autocomplete="current-password"]')).toBeVisible();
    await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible();
  });
});

test.describe('Eagle — EFOS Route Smoke', () => {
  test('route "/" renders EFOS production queue', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /production queue/i })).toBeVisible();
    await expect(page.getByText(/immutable job package/i)).toBeVisible();
  });

  test('route "/print" renders EFOS print console', async ({ page }) => {
    await page.goto('/print');
    await expect(page.getByRole('heading', { name: /print console/i })).toBeVisible();
    await expect(page.getByText(/pipeline conductor/i)).toBeVisible();
  });

  test('route "/print/[id]" renders pipeline dossier and stage actions', async ({ page }) => {
    await page.goto('/print');
    const dossierLinks = page.locator('a[href^="/print/"]');
    const dossierCount = await dossierLinks.count();

    if (dossierCount > 0) {
      await dossierLinks.first().click();
    } else {
      await page.goto('/print/job_demo_qc_001?v=1');
    }

    await expect(page).toHaveURL(/\/print\/[^/?]+/);
    await expect(page.getByRole('heading', { name: /pipeline dossier/i })).toBeVisible();
    await expect(page.getByText(/run job-100 pull/i)).toBeVisible();
  });

  test('route "/job" renders EFOS ops dossier', async ({ page }) => {
    await page.goto('/print/job_demo_qc_001?v=1');
    const opsLink = page.getByRole('link', { name: /open ops dossier/i });
    const hasOpsLink = await opsLink.count();

    if (hasOpsLink > 0) {
      await opsLink.click();
    } else {
      await page.goto('/job?id=job_demo_qc_001&v=1');
    }

    await expect(page).toHaveURL(/\/job(\?|$)/);
    await expect(page.getByRole('heading', { name: /efos job dossier/i })).toBeVisible();
  });

  test('route "/qc" renders QC gate', async ({ page }) => {
    await page.goto('/qc');
    await expect(page.getByRole('heading', { name: /qc gate/i })).toBeVisible();
    await expect(page.getByText(/pending exceptions/i)).toBeVisible();
  });

  test('route "/shipping" renders shipping closeout queue', async ({ page }) => {
    await page.goto('/shipping');
    await expect(page.getByRole('heading', { name: /shipping/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /ready to ship/i })).toBeVisible();
  });

  test('route "/fulfillment" renders fulfillment state view', async ({ page }) => {
    await page.goto('/fulfillment');
    await expect(page.getByRole('heading', { name: /fulfillment/i })).toBeVisible();
    await expect(page.getByText(/efos production state/i)).toBeVisible();
  });
});

test.describe('Eagle — Navigation', () => {
  test('sidebar links navigate core EFOS pages', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('navigation')).toBeVisible();

    await page.getByRole('link', { name: /print console/i }).click();
    await expect(page).toHaveURL(/\/print$/);

    await page.getByRole('link', { name: /fulfillment/i }).click();
    await expect(page).toHaveURL(/\/fulfillment$/);

    await page.getByRole('link', { name: /quality control/i }).click();
    await expect(page).toHaveURL(/\/qc$/);

    await page.getByRole('link', { name: /shipping/i }).click();
    await expect(page).toHaveURL(/\/shipping$/);
  });
});
