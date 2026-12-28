import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.MENU_TAX_TEST_URL || 'http://127.0.0.1:5185';
const output = resolve('.tmp/menu-item-tax'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:12px"><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
await import('/@vite/client');await import('/tests/fixtures/ComboExtraPricingHarness.tsx');</script></body></html>`;
const scenarios = [
  { code: '4', percentage: 15, base: '$5.22', tax: '$0.78', label: 'Base gravada' },
  { code: '8', percentage: 8, base: '$5.56', tax: '$0.44', label: 'Base gravada' },
  { code: '0', percentage: 0, base: '$6.00', tax: null, label: 'Base 0%' },
  { code: '7', percentage: 0, base: '$6.00', tax: null, label: 'Base exenta' },
];
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } });
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let scenario = scenarios[0], writes = [], saved, detailCalls = 0;
    const item = () => ({ id: 'wings', name: 'Alitas del duende', generalName: 'Combo 6 alitas', menuCategoryId: 'category',
      categoryName: 'Alitas Crispy', price: 6, isActive: true, availableForSale: true, saleVisibility: 'MenuAndPromotions',
      hasModifiers: true, taxRateId: 'tax', taxRateName: `IVA ${scenario.percentage}%`,
      taxRatePercentage: scenario.percentage, taxRateSriCode: scenario.code,
      modifierGroups: [{ id: 'sauces', name: 'Salsa', isRequired: true, minSelections: 1, maxSelections: 1,
        allowDuplicates: false, isActive: true, options: [{ id: 'pineapple', name: 'Pina', priceDelta: 0, isTracked: false, isActive: true }] }] });
    await page.route('**/__menu_tax*', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      if (request.method() !== 'GET') {
        assert.ok(path.endsWith('/pos/ordenes') || path.endsWith('/pos/ordenes/fixture/items'));
        const data = request.postDataJSON(); writes.push(data);
        assert.deepEqual(data.items[0].modifierSelections, [{ modifierOptionId: 'pineapple', quantity: 1 }]);
        saved = { id: 'fixture', number: 1, type: 'Takeout', status: 'Draft', total: 6,
          items: [{ id: 'line', menuItemId: 'wings', itemName: 'Alitas del duende - Combo 6 alitas', quantity: 1,
            status: 'Pending', unitPrice: 6, totalPrice: 6, discountAmount: 0,
            modifierSelections: [{ modifierOptionId: 'pineapple', optionName: 'Pina', quantity: 1, unitPriceDelta: 0 }] }] };
        return route.fulfill({ json: saved });
      }
      if (path.endsWith('/menu/categorias')) return route.fulfill({ json: [{ id: 'category', name: 'Alitas Crispy' }] });
      if (path.endsWith('/menu/items')) return route.fulfill({ json: [{ ...item(), modifierGroups: [] }] });
      if (path.endsWith('/menu/items/wings')) { detailCalls++; return route.fulfill({ json: item() }); }
      if (path.endsWith('/pos/ordenes/fixture')) return route.fulfill({ json: saved });
      return route.fulfill({ json: [] });
    });
    const summaryRow = label => page.getByText(label, { exact: true }).locator('xpath=ancestor::div[1]');
    async function assertBreakdown() {
      await summaryRow('Total (IVA incluido)').getByText('$6.00', { exact: true }).waitFor();
      await summaryRow(scenario.label).getByText(scenario.base, { exact: true }).waitFor();
      if (scenario.tax) {
        await summaryRow('IVA incluido').getByText(scenario.tax, { exact: true }).waitFor();
        assert.equal(await page.getByText('Base exenta', { exact: true }).count(), 0);
        assert.equal(await page.getByText('Base 0%', { exact: true }).count(), 0);
      } else {
        assert.equal(await page.getByText('IVA incluido', { exact: true }).count(), 0);
        assert.equal(await page.getByText('Base gravada', { exact: true }).count(), 0);
      }
    }
    for (scenario of scenarios) {
      writes = []; detailCalls = 0;
      await page.goto(`${base}/__menu_tax`);
      await page.locator('.ant-card-hoverable').filter({ hasText: 'Alitas del duende' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'plus', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Agregar al pedido', exact: true }).click();
      await assertBreakdown(); assert.equal(detailCalls, 1, 'Selecting sauce loads detail without losing tax');
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
      if (scenario.percentage === 15) {
        await page.waitForTimeout(250);
        await page.locator('.pos-order-summary').screenshot({ path: resolve(output, `iva15-${width}.png`) });
      }
      await page.getByRole('button', { name: /Guardar borrador/ }).click();
      await page.waitForFunction(() => document.body.dataset.saved === 'yes');
      assert.equal(writes.length, 1);
      await page.goto(`${base}/__menu_tax?reopen=1`);
      await assertBreakdown(); assert.equal(detailCalls, 2, 'Reopening also keeps the configured rate');
    }
    assert.deepEqual(errors, []);
    await context.close(); console.log(`Menu item tax browser checks passed at ${width}px: 15%, 8%, zero-rated, exempt, sauce selection and draft reopen.`);
  }
} finally { await browser.close(); }
