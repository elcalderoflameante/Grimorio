import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.POS_UI_TEST_URL || 'http://127.0.0.1:5173';
const before = process.env.POS_UI_PHASE === 'before';
const output = resolve(`.tmp/pos-ui-${before ? 'before' : 'after'}`);
mkdirSync(output, { recursive: true });
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:16px;background:#f3eadc"><div id="root"></div>
<script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
window.__vite_plugin_react_preamble_installed__ = true;
await import('/@vite/client');
await import('/tests/fixtures/PosUiHarness.tsx');
</script></body></html>`;
const startedAt = new Date(Date.now() - 34 * 60_000).toISOString();
const tables = Array.from({ length: 14 }, (_, i) => ({
  id: `table-${i + 1}`, code: String(i + 1), branchId: 'fixture', isActive: true,
  capacity: i === 5 ? 8 : 4, area: i < 8 ? 'Principal' : 'Superior',
  currentStatus: i === 1 ? 'Draft' : i === 3 || i === 7 ? 'Occupied' : 'Free',
  currentOrderStartedAt: i === 1 || i === 3 || i === 7 ? startedAt : null,
  currentOrderWaiterName: i === 3 || i === 7 ? 'Jessica Chicaiza' : null,
  pendingPaymentTotal: i === 3 ? 97.5 : i === 7 ? 20.5 : 0,
}));
const items = Array.from({ length: 30 }, (_, i) => ({
  id: `item-${i}`, menuItemId: `menu-${i}`, itemName: i ? `Plato ${i + 1}` : 'Gema del dragon - Ribeye con ensalada y papas fritas',
  quantity: 2, status: 'Ready', unitPrice: 5, totalPrice: 10, modifierSelections: [],
}));
const order = { id: 'fixture', number: 597, status: 'Ready', type: 'Takeout', items, subtotal: 300, total: 300, tax: 0, discount: 0, createdAt: '2026-11-24T17:26:00Z' };
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
  for (const [width, height] of [[320, 640], [390, 700], [660, 570], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/__pos_ui_trial*', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      if (route.request().method() !== 'GET') {
        writes.push(route.request().url());
        return route.abort();
      }
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/tableservice/tables')) return route.fulfill({ json: tables });
      if (path.endsWith('/pos/ordenes/fixture')) return route.fulfill({ json: order });
      if (path.endsWith('/sesion-activa')) return route.fulfill({ json: { id: 'session' } });
      if (path.endsWith('/metodos-pago')) return route.fulfill({ json: [{ id: 'cash', name: 'Efectivo', isCash: true, isActive: true }] });
      return route.fulfill({ json: [] });
    });
    await page.goto(`${base}/__pos_ui_trial?view=map`);
    await page.getByText('Mesa 14', { exact: true }).waitFor();
    await page.screenshot({ path: resolve(output, `tables-${width}.png`), fullPage: true });
    if (!before) {
      const states = await page.locator('.tables-map-tile').evaluateAll(tiles => tiles.map(tile => {
        const label = tile.querySelector('.tables-map-status');
        const style = getComputedStyle(label), tileStyle = getComputedStyle(tile);
        return { state: tile.dataset.status, color: style.color, background: style.backgroundColor,
          tileBackground: tileStyle.backgroundColor, border: tileStyle.borderInlineStartWidth, icon: !!label.querySelector('svg') };
      }));
      const luminance = rgb => {
        const values = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => {
          const channel = value / 255;
          return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
        });
        return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
      };
      const contrast = (a, b) => {
        const values = [luminance(a), luminance(b)].sort((a, b) => b - a);
        return (values[0] + .05) / (values[1] + .05);
      };
      assert.deepEqual([...new Set(states.map(s => s.state))].sort(), ['draft', 'free', 'occupied']);
      assert.equal(new Set(states.map(s => s.tileBackground)).size, 3, 'Distinct table backgrounds');
      for (const state of states) {
        assert.ok(contrast(state.color, state.background) >= 4.5, `${state.state}: readable status text`);
        assert.ok(state.icon && parseFloat(state.border) >= 4, 'State has icon and strong border');
      }
      const tile = page.getByRole('button', { name: /^Mesa 4,/ });
      await tile.focus();
      assert.equal(await tile.evaluate(el => el.matches(':focus-visible')), true);
      assert.notEqual(await tile.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
      await tile.press('Enter');
      assert.equal(await page.locator('body').getAttribute('data-selected-table'), 'table-4');
      await tile.press('Space');
      assert.equal(await page.locator('body').getAttribute('data-selected-table'), 'table-4');
      assert.equal(await page.getByRole('button', { name: /^Mesa \d+,/ }).count(), 14);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.goto(`${base}/__pos_ui_trial?view=payment`);
    const opener = page.getByRole('button', { name: 'Cobrar', exact: true });
    await opener.click();
    const modal = page.locator('.order-payment-modal');
    await modal.getByRole('tab', { name: 'Cuenta dividida' }).click();
    await modal.getByRole('checkbox', { name: `Seleccionar ${items[0].itemName}`, exact: true }).check();
    assert.equal(await modal.getByLabel('Subtotal de Cliente 1', { exact: true }).innerText(), '$10.00');
    await modal.screenshot({ path: resolve(output, `payment-${width}.png`) });
    if (!before) {
      const footer = modal.locator('.ant-modal-footer');
      const nameBox = await modal.locator('.payment-item-name').first().boundingBox();
      assert.ok(nameBox.width >= 120, 'Dish name must remain readable, including on narrow screens');
      assert.ok(await footer.isVisible());
      const visibleFooter = async () => {
        const box = await footer.boundingBox();
        assert.ok(box && box.y >= 0 && box.y + box.height <= height, `Footer outside viewport: ${JSON.stringify(box)}`);
      };
      await visibleFooter();
      const body = modal.locator('.ant-modal-body');
      await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
      const context = await modal.locator('.client-payment-context').boundingBox();
      const bodyBox = await body.boundingBox();
      assert.ok(Math.abs(context.y - bodyBox.y) < 2, 'Client summary remains visible');
      await visibleFooter();
      assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth));
      const input = modal.getByRole('spinbutton', { name: `Cantidad de ${items[0].itemName}`, exact: true });
      await input.focus();
      const inputBox = await input.boundingBox();
      assert.ok(inputBox.y >= context.y + context.height - 1, 'Sticky summary must not cover focused field');
      await modal.screenshot({ path: resolve(output, `payment-scrolled-${width}.png`) });
      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'hidden' });
      await opener.waitFor({ state: 'visible' });
    }
    assert.deepEqual(writes, [], 'No real payment or inventory writes');
    assert.deepEqual(errors, []);
    console.log(`${before ? 'Before' : 'After'} ${width}x${height}: screenshots, totals${before ? '' : ', status contrast, keyboard, sticky context and visible footer'}; no writes.`);
    await page.close();
  }
} finally { await browser.close(); }
