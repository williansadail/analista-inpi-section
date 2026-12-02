import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import { chromium } from '@playwright/test';

const targetUrl = 'https://busca.inpi.gov.br/pePI/';
const screenshotPath = resolve('artifacts/investigation/inpi-home.png');

await mkdir(dirname(screenshotPath), { recursive: true });

const browser = await chromium.launch({ headless: false });

try {
  const page = await browser.newPage();

  const response = await page.goto(targetUrl, {
    waitUntil: 'load',
    timeout: 30_000,
  });

  const title = await page.title();
  const finalUrl = page.url();
  const navigationStatus = response?.status();

  await page.screenshot({
    path: screenshotPath,
    fullPage: true,
  });

  console.log(`Title: ${title}`);
  console.log(`Final URL: ${finalUrl}`);
  console.log(`Navigation status: ${navigationStatus ?? 'unavailable'}`);
  console.log(`Screenshot: ${screenshotPath}`);
} finally {
  await browser.close();
}
