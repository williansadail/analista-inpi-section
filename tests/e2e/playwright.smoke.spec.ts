import { expect, test } from '@playwright/test';

test('starts Chromium without accessing an external service', async ({ page }) => {
  await page.goto('about:blank');

  await expect(page.locator('body')).toBeVisible();
});
