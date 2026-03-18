import { expect, type Page } from '@playwright/test';

/**
 * Assert that ARC theme CSS has loaded.
 * This catches regressions where pages render as raw HTML without Tailwind/theme styles.
 */
export async function expectArcThemeLoaded(page: Page): Promise<void> {
  const themeSnapshot = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    return {
      arcBlack: root.getPropertyValue('--arc-black').trim(),
      arcText: root.getPropertyValue('--arc-text-1').trim(),
      bodyBackground: body.backgroundColor,
    };
  });

  expect(themeSnapshot.arcBlack).not.toBe('');
  expect(themeSnapshot.arcText).not.toBe('');
  expect(themeSnapshot.bodyBackground).not.toBe('rgba(0, 0, 0, 0)');
}
