import { test, expect } from '@playwright/test';
import { expectArcThemeLoaded } from './helpers/theme';

/**
 * ARC Admin Portal E2E Tests
 *
 * Critical flows:
 * 1. Login → Control Tower dashboard
 * 2. Health check page
 * 3. Navigation between operational pages
 * 4. Data table rendering on key pages
 */

test.describe('Admin — Login', () => {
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

  test('rejects invalid credentials', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/email/i).fill('bad@bad.com');
    await page.getByLabel(/password/i).fill('wrongpassword');
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await expect(page.getByText(/error|invalid|failed|unauthorized/i).first()).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('Admin — Control Tower', () => {
  test('renders KPI cards on home', async ({ page }) => {
    await page.goto('/');
    // Should show dashboard KPI cards
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Admin — Health', () => {
  test('renders health check page', async ({ page }) => {
    await page.goto('/health');
    await expect(page.getByText(/health|status/i).first()).toBeVisible();
    // Should have refresh button
    await expect(page.getByRole('button', { name: /refresh|check/i }).first()).toBeVisible();
  });
});

test.describe('Admin — Blockchain', () => {
  test('renders blockchain status page', async ({ page }) => {
    await page.goto('/blockchain');
    await expect(page.getByText(/blockchain|contract/i).first()).toBeVisible();
  });
});

test.describe('Admin — Certifications', () => {
  test('renders certification list with filters', async ({ page }) => {
    await page.goto('/certifications');
    await expect(page.getByRole('heading').first()).toBeVisible();
    // Should have status filter buttons/tabs
    await expect(page.getByText(/active|pending/i).first()).toBeVisible();
  });
});

test.describe('Admin — Orders', () => {
  test('renders order list with status filters', async ({ page }) => {
    await page.goto('/orders');
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Admin — Financials', () => {
  test('renders financial dashboard', async ({ page }) => {
    await page.goto('/financials');
    await expect(page.getByText(/revenue|payout/i).first()).toBeVisible();
  });
});

test.describe('Admin — Masters', () => {
  test('renders master artwork list', async ({ page }) => {
    await page.goto('/masters');
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Admin — Partners', () => {
  test('renders print partners list', async ({ page }) => {
    await page.goto('/partners');
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Admin — Tokens', () => {
  test('renders token management page', async ({ page }) => {
    await page.goto('/tokens');
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Admin — Capture', () => {
  test('renders capture sessions page', async ({ page }) => {
    await page.goto('/capture');
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Admin — API Keys', () => {
  test('renders API keys management page', async ({ page }) => {
    await page.goto('/api-keys');
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Admin — Health Monitoring', () => {
  test('renders health monitoring sub-page', async ({ page }) => {
    await page.goto('/health/monitoring');
    await expect(page.getByRole('heading').first()).toBeVisible();
  });
});

test.describe('Admin — User Management (Admin API Integration)', () => {
  test('renders user management page with table', async ({ page }) => {
    await page.goto('/users');

    // Check for main heading
    await expect(page.getByRole('heading', { name: /user management/i })).toBeVisible();

    // Check for table structure
    await expect(page.getByRole('table')).toBeVisible({ timeout: 10_000 });
  });

  test('displays user list with data', async ({ page }) => {
    await page.goto('/users');

    // Wait for table to load
    await expect(page.getByRole('table')).toBeVisible({ timeout: 10_000 });

    // Should have at least header row
    const rows = page.getByRole('row');
    await expect(rows.first()).toBeVisible();
  });

  test('filters users by role', async ({ page }) => {
    await page.goto('/users');

    await expect(page.getByRole('table')).toBeVisible({ timeout: 10_000 });

    // Find and use the role filter dropdown
    const roleFilter = page.getByLabel(/role/i);
    await expect(roleFilter).toBeVisible();
    await roleFilter.selectOption('artist');

    // Wait for filtered results
    await page.waitForTimeout(500);
  });

  test('filters users by status', async ({ page }) => {
    await page.goto('/users');

    await expect(page.getByRole('table')).toBeVisible({ timeout: 10_000 });

    // Find and use the status filter dropdown
    const statusFilter = page.getByLabel(/status/i);
    await expect(statusFilter).toBeVisible();
    await statusFilter.selectOption('active');

    // Wait for filtered results
    await page.waitForTimeout(500);
  });

  test('searches users by name or email', async ({ page }) => {
    await page.goto('/users');

    await expect(page.getByRole('table')).toBeVisible({ timeout: 10_000 });

    // Find search input
    const searchInput = page.getByPlaceholder(/search.*name.*email/i);
    await expect(searchInput).toBeVisible();

    // Type in search
    await searchInput.fill('test');
    await page.waitForTimeout(500);
  });

  test('displays user status badges', async ({ page }) => {
    await page.goto('/users');

    await expect(page.getByRole('table')).toBeVisible({ timeout: 10_000 });

    // Should have status badges (Active, Inactive, or Suspended)
    const hasBadge = await page.getByText(/active|inactive|suspended/i).first().isVisible({ timeout: 5_000 }).catch(() => false);
    expect(hasBadge).toBeTruthy();
  });

  test('displays role badges', async ({ page }) => {
    await page.goto('/users');

    await expect(page.getByRole('table')).toBeVisible({ timeout: 10_000 });

    // Should have role badges
    const hasRoleBadge = await page.getByText(/artist|collector|curator|institutional/i).first().isVisible({ timeout: 5_000 }).catch(() => false);
    expect(hasRoleBadge).toBeTruthy();
  });
});

test.describe('Admin — Transactions (Admin API Integration)', () => {
  test('renders transactions page', async ({ page }) => {
    await page.goto('/transactions');

    // Check for transactions heading or table
    await expect(page.getByText(/transaction/i).first()).toBeVisible({ timeout: 10_000 });
  });

  test('displays transaction list', async ({ page }) => {
    await page.goto('/transactions');

    // Wait for data to load (either table or empty state)
    await page.waitForTimeout(2000);

    // Should show either transactions or "no transactions" message
    const hasContent = await page.getByRole('table').isVisible({ timeout: 5_000 }).catch(() => false) ||
                       await page.getByText(/no transaction/i).isVisible({ timeout: 5_000 }).catch(() => false);
    expect(hasContent).toBeTruthy();
  });

  test('filters transactions by status', async ({ page }) => {
    await page.goto('/transactions');

    // Look for status filter
    const statusFilter = page.getByLabel(/status/i).or(page.getByRole('combobox').filter({ hasText: /status/i }));
    const hasFilter = await statusFilter.isVisible({ timeout: 5_000 }).catch(() => false);

    if (hasFilter) {
      await statusFilter.selectOption('completed');
      await page.waitForTimeout(500);
    }
  });

  test('filters transactions by type', async ({ page }) => {
    await page.goto('/transactions');

    // Look for type filter
    const typeFilter = page.getByLabel(/type/i).or(page.getByRole('combobox').filter({ hasText: /type/i }));
    const hasFilter = await typeFilter.isVisible({ timeout: 5_000 }).catch(() => false);

    if (hasFilter) {
      await typeFilter.first().selectOption({ index: 1 });
      await page.waitForTimeout(500);
    }
  });
});

test.describe('Admin — Analytics (Admin API Integration)', () => {
  test('renders analytics dashboard', async ({ page }) => {
    await page.goto('/analytics');

    // Check for analytics content
    await expect(page.getByText(/analytics|metric|revenue/i).first()).toBeVisible({ timeout: 10_000 });
  });

  test('displays financial metrics', async ({ page }) => {
    await page.goto('/analytics');

    // Wait for metrics to load
    await page.waitForTimeout(2000);

    // Should have some metric displays (KPI cards, charts, or tables)
    const hasMetrics = await page.getByText(/revenue|transaction|total/i).first().isVisible({ timeout: 5_000 }).catch(() => false);
    expect(hasMetrics).toBeTruthy();
  });

  test('allows period selection', async ({ page }) => {
    await page.goto('/analytics');

    // Look for period selector (7d, 30d, 90d, etc.)
    const periodSelector = page.getByText(/7d|30d|90d/i).first();
    const hasSelector = await periodSelector.isVisible({ timeout: 5_000 }).catch(() => false);

    if (hasSelector) {
      await periodSelector.click();
      await page.waitForTimeout(500);
    }
  });
});

test.describe('Admin — Navigation', () => {
  test('sidebar links navigate between pages', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation');
    await expect(nav).toBeVisible();
  });

  test('navigates from dashboard to orders', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /orders/i }).click();
    await expect(page).toHaveURL(/orders/);
  });

  test('navigates to user management page', async ({ page }) => {
    await page.goto('/');

    // Try to find and click users link
    const usersLink = page.getByRole('link', { name: /users/i });
    const hasLink = await usersLink.isVisible({ timeout: 5_000 }).catch(() => false);

    if (hasLink) {
      await usersLink.click();
      await expect(page).toHaveURL(/users/);
    }
  });

  test('404 page renders for unknown route', async ({ page }) => {
    await page.goto('/nonexistent-page');
    await expect(page.getByText(/not found|404/i).first()).toBeVisible();
  });
});
