import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.QR_TEST_URL || 'http://127.0.0.1:5173';
const output = resolve('.tmp/qr-without-brasa');
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const width of [320, 390, 1024]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [], writes = [], calls = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    await page.route('**/hubs/**', route => route.fulfill({ status: 503, body: '' }));
    await page.route('**/api/**', route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      calls.push(path);
      if (request.method() !== 'GET') {
        writes.push(path); return route.fulfill({ status: 500, json: { message: 'Writes forbidden' } });
      }
      if (path.endsWith('/public/table/fixture-qr')) return route.fulfill({ json: {
        tableId: '10000000-0000-4000-8000-000000000001', code: 'VIP 1', isActive: true,
        publicMenuEnabled: true, publicOrderingEnabled: true,
      } });
      if (path.endsWith('/fixture-qr/menu')) return route.fulfill({ json: {
        categories: [{ id: 'steaks', name: 'Carnes', order: 1 }],
        items: [{ id: 'ribeye', menuCategoryId: 'steaks', categoryName: 'Carnes',
          name: 'Ribeye de prueba', generalName: 'Ribeye', price: 11.5, isAvailable: true,
          saleVisibility: 'MenuAndPromotions', modifierGroups: [], description: 'Plato ficticio' }],
        promotions: [],
      } });
      return route.fulfill({ json: null });
    });
    await page.goto(`${base}/mesa/fixture-qr`);
    await page.getByText('Ribeye de prueba', { exact: true }).waitFor();
    assert.equal(await page.locator('canvas').count(), 0);
    assert.equal(await page.getByText('Brasa', { exact: true }).count(), 0);
    assert.equal(calls.some(path => /conversation|kiosk/.test(path)), false);
    assert.deepEqual(writes, []); assert.deepEqual(errors, []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: `${output}/${width}.png`, fullPage: true });
    await page.close();
    console.log(`QR ${width}px: normal menu, no avatar, no conversation calls, no writes.`);
  }
} finally { await browser.close(); }
