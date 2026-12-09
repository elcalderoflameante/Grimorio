import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.USER_TEST_URL || 'http://127.0.0.1:5180';
const output = resolve('.tmp/user-list'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:16px"><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
await import('/@vite/client');await import('/tests/fixtures/UserListHarness.tsx');</script></body></html>`;
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = [], writes = [];
    page.on('pageerror', e => errors.push(e.message));
    const users = [
      { id: 'inactive', firstName: 'Inactiva', lastName: 'Checks', email: 'inactive@checks.invalid', isActive: false, roles: [] },
      ...Array.from({ length: 11 }, (_, i) => ({ id: `active-${i}`, firstName: `Activa${i}`, lastName: 'Checks', email: `active${i}@checks.invalid`, isActive: true, roles: [] })),
    ];
    await page.route('**/__users*', r => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      const r = route.request(), path = new URL(r.url()).pathname;
      if (r.method() === 'PUT' && path.endsWith('/users/inactive')) {
        const data = r.postDataJSON(); writes.push(data); Object.assign(users[0], data);
        return route.fulfill({ json: users[0] });
      }
      assert.equal(r.method(), 'GET', 'No live writes');
      return route.fulfill({ json: path.endsWith('/users') ? users : [] });
    });
    await page.goto(`${base}/__users`);
    const toggle = page.getByRole('switch', { name: 'Mostrar inactivos', exact: true });
    await page.getByText('active0@checks.invalid', { exact: true }).waitFor();
    assert.equal(await toggle.isChecked(), false);
    assert.equal(await page.getByText('inactive@checks.invalid', { exact: true }).count(), 0);
    await page.locator('.ant-pagination-item-2').click();
    await page.getByText('active10@checks.invalid', { exact: true }).waitFor();
    await toggle.click();
    await page.getByText('inactive@checks.invalid', { exact: true }).waitFor();
    assert.ok(await page.locator('.ant-pagination-item-1').evaluate(el => el.classList.contains('ant-pagination-item-active')), 'Changing filter resets page');
    await page.screenshot({ path: resolve(output, `include-inactive-${width}.png`), fullPage: true });
    await page.getByRole('row').filter({ hasText: 'inactive@checks.invalid' }).getByRole('button', { name: 'Editar usuario', exact: true }).click();
    await page.getByRole('dialog').locator('#isActive').click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal(writes.length, 1); assert.equal(writes[0].isActive, true);
    assert.equal(await toggle.isChecked(), true, 'Save preserves filter');
    await toggle.click();
    await page.getByText('inactive@checks.invalid', { exact: true }).waitFor();
    assert.equal(await toggle.isChecked(), false, 'Reactivated user stays visible among active users');
    users[0].isActive = false;
    await page.goto(`${base}/__users?readonly`);
    await page.getByText('active0@checks.invalid', { exact: true }).waitFor();
    assert.equal(await page.getByText('inactive@checks.invalid', { exact: true }).count(), 0);
    await toggle.click(); await page.getByText('inactive@checks.invalid', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Editar usuario', exact: true }).count(), 0);
    assert.deepEqual(errors, []);
    console.log(`Users ${width}px: active default, include inactive, pagination reset, reactivation and read-only filter passed.`);
    await page.close();
  }
} finally { await browser.close(); }
