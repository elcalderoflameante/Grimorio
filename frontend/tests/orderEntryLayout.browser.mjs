import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.ORDER_ENTRY_TEST_URL || 'http://127.0.0.1:5185';
const output = resolve('.tmp/order-entry-layout'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
await import('/@vite/client');await import('/tests/fixtures/OrderEntryLayoutHarness.tsx');</script></body></html>`;
const options = [{ id: 'fries', name: 'Frita', priceDelta: 0, isActive: true }, { id: 'beef', name: 'Res', priceDelta: 0, isActive: true }];
const items = [
  ['beer', 'Cerveza cremosa', 3.5], ['lomo', 'Trono imperial - Lomo-Pollo montado', 6.75],
  ['brocheta', 'Brocheta mixta', 6], ['burger', 'Rugido del leon - Hamburguesa con tocino y queso', 5.25],
].map(([id, name, price]) => ({ id, name, price, menuCategoryId: 'cat', categoryName: 'Picadas', isActive: true,
  availableForSale: true, saleVisibility: 'MenuAndPromotions', hasModifiers: false, taxRatePercentage: 15, taxRateSriCode: '4',
  modifierGroups: id === 'lomo' || id === 'brocheta' ? [{ id: 'choices', name: 'Opciones', options }] : [] }));
const promo = { id: 'promo', name: 'Brocheta del dia', type: 'FixedPrice', fixedPrice: 5, paymentPolicy: 'AnyPayment',
  isActive: true, isCurrentlyActive: true, daysOfWeekMask: 0, menuItemIds: ['brocheta'], menuCategoryIds: [] };
const order = { id: 'fixture', number: 597, type: 'DineIn', tableId: 'table', tableCode: 'Mesa 22', status: 'Draft',
  subtotal: 28.5, discountTotal: 1, taxableBase15: 23.91, taxableBase0: 0, taxableBaseExempt: 0, iva15: 3.59,
  taxAmount: 3.59, total: 27.5, items: items.map((item, index) => ({
    id: `item-${item.id}`, menuItemId: item.id, itemName: item.name, quantity: index === 0 ? 3 : 1,
    status: 'Pending', unitPrice: item.price, totalPrice: index === 0 ? 10.5 : item.id === 'brocheta' ? 5 : item.price,
    discountAmount: item.id === 'brocheta' ? 1 : 0, promotionId: item.id === 'brocheta' ? 'promo' : undefined,
    notes: item.id === 'lomo' ? 'Sin papa solo ensalada, servir sin cebolla y con la salsa aparte.' : undefined,
    modifierSelections: item.id === 'lomo' || item.id === 'brocheta'
      ? [{ modifierOptionId: 'fries', optionName: 'Frita', quantity: 1, unitPriceDelta: 0 }] : [],
  })) };
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
  for (const width of [390, 1024, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } });
    const page = await context.newPage(); page.setDefaultTimeout(30000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const writes = []; let confirmed = false;
    await page.route('**/__order_entry*', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== 'GET') {
        assert.ok(path.endsWith('/pos/ordenes/fixture/items'), `Unexpected write: ${path}`);
        writes.push(route.request().postDataJSON()); return route.fulfill({ json: order });
      }
      if (path.endsWith('/menu/categorias')) return route.fulfill({ json: [{ id: 'cat', name: 'Picadas' }] });
      if (path.endsWith('/menu/items')) return route.fulfill({ json: items });
      if (path.includes('/menu/items/') && items.some(item => path.endsWith(`/${item.id}`))) return route.fulfill({ json: items.find(item => path.endsWith(`/${item.id}`)) });
      if (path.endsWith('/disponibilidad')) return route.fulfill({ json: items.map(item => ({ menuItemId: item.id, isTracked: true, isAvailable: true,
        availableQuantity: item.id === 'beer' ? 4 : 20, components: [] })) });
      if (path.endsWith('/pos/promociones')) return route.fulfill({ json: [promo] });
      if (path.endsWith('/pos/ordenes/fixture')) return route.fulfill({ json: confirmed
        ? { ...order, status: 'Confirmed', items: [order.items[3]], total: 5.25 } : order });
      if (path.endsWith('/sesion-activa')) return route.fulfill({ json: { id: 'session' } });
      return route.fulfill({ json: [] });
    });
    const beer = () => page.locator('.pos-order-entry').filter({ has: page.locator('.pos-order-entry__name', { hasText: 'Cerveza cremosa' }) });
    async function checkGeometry() {
      const rows = await page.locator('.pos-order-entry').evaluateAll(elements => elements.map(row => {
        const rect = row.getBoundingClientRect();
        const selectors = ['.pos-order-entry__quantity', '.pos-order-entry__name', '.pos-order-entry__amount', '.pos-order-entry__actions'];
        const parts = selectors.map(selector => {
          const element = row.querySelector(selector), box = element.getBoundingClientRect();
          return { x: box.x, y: box.y, width: box.width, height: box.height };
        });
        return { x: rect.x, width: rect.width, height: rect.height, scrollWidth: row.scrollWidth, parts };
      }));
      for (const row of rows) {
        assert.ok(row.scrollWidth <= row.width + 1, 'No horizontal overflow inside order rows');
        assert.ok(row.x >= 0 && row.x + row.width <= width + 1, 'Order row fits viewport');
        for (let a = 0; a < row.parts.length; a++) for (let b = a + 1; b < row.parts.length; b++) {
          const first = row.parts[a], second = row.parts[b];
          const overlapX = Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x);
          const overlapY = Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y);
          assert.ok(overlapX < 1 || overlapY < 1, 'Quantity/name/amount/actions never overlap');
        }
      }
      return rows;
    }
    await page.goto(`${base}/__order_entry`);
    await beer().getByText('$10.50', { exact: true }).waitFor();
    assert.equal(await page.locator('.pos-order-entry').count(), 4);
    const total = () => page.getByText('Total (IVA incluido)', { exact: true }).locator('xpath=ancestor::div[1]');
    try { await total().getByText('$27.50', { exact: true }).waitFor(); }
    catch (error) { console.error(await page.locator('.pos-order-summary').innerText()); throw error; }
    assert.equal(await beer().locator('.pos-order-entry__notes').count(), 0, 'Empty observations do not create a text row');
    assert.equal(await page.locator('.pos-order-summary').getByText(/Stock:/).count(), 0, 'No duplicate stock tags in summary');
    await page.getByText('Disponible: 4', { exact: true }).waitFor();
    const geometry = await checkGeometry();
    assert.ok(geometry[0].height <= (width === 390 ? 72 : 52), 'Simple item stays compact');
    await page.locator('.pos-order-summary').screenshot({ path: resolve(output, `draft-${width}.png`) });
    await beer().getByRole('button', { name: 'Aumentar cantidad de Cerveza cremosa', exact: true }).click();
    await beer().getByText('$14.00', { exact: true }).waitFor();
    assert.ok(await beer().getByRole('button', { name: 'Aumentar cantidad de Cerveza cremosa', exact: true }).isDisabled(), 'Stock limit still enforced');
    await beer().getByRole('button', { name: 'Disminuir cantidad de Cerveza cremosa', exact: true }).click();
    await beer().getByRole('spinbutton').fill('2'); await beer().getByRole('spinbutton').blur();
    await beer().getByText('$7.00', { exact: true }).waitFor();
    await beer().getByRole('spinbutton').fill('3'); await beer().getByRole('spinbutton').blur();
    await beer().getByRole('button', { name: 'Observacion de Cerveza cremosa', exact: true }).click();
    const observation = 'Servir bien fria y sin hielo. '.repeat(4);
    await page.getByRole('dialog').getByRole('textbox').fill(observation);
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar', exact: true }).click();
    await beer().getByText(`Obs: ${observation.trim()}`, { exact: true }).waitFor();
    await checkGeometry();
    await page.getByRole('button', { name: `Quitar ${items[3].name}`, exact: true }).click();
    assert.equal(await page.locator('.pos-order-entry').count(), 3);
    await total().getByText('$22.25', { exact: true }).waitFor();
    await page.getByRole('button', { name: /Guardar borrador/ }).click();
    await page.waitForFunction(() => document.body.dataset.saved === 'yes');
    assert.equal(writes.length, 1);
    assert.equal(writes[0].items.length, 3);
    assert.equal(writes[0].items[0].quantity, 3);
    assert.equal(writes[0].items[0].notes, observation);
    assert.equal(writes[0].items[2].promotionId, 'promo');
    assert.deepEqual(writes[0].items[1].modifierSelections, [{ modifierOptionId: 'fries', quantity: 1 }]);

    confirmed = true;
    await page.goto(`${base}/__order_entry?confirmed=1`);
    const beerCard = page.locator('.ant-card-hoverable').filter({ has: page.getByText('Cerveza cremosa', { exact: true }) });
    await beerCard.click(); await beerCard.click();
    await beer().getByText('$7.00', { exact: true }).waitFor();
    await beer().getByRole('button', { name: 'Disminuir cantidad de Cerveza cremosa', exact: true }).click();
    await beer().getByText('$3.50', { exact: true }).waitFor();
    await beer().getByRole('button', { name: 'Aumentar cantidad de Cerveza cremosa', exact: true }).click();
    await beer().getByRole('button', { name: 'Observacion de Cerveza cremosa', exact: true }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('Muy fria');
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar', exact: true }).click();
    await beer().getByText('Obs: Muy fria', { exact: true }).waitFor();
    await checkGeometry();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.waitForTimeout(300);
    await page.locator('.pos-order-summary').screenshot({ path: resolve(output, `new-items-${width}.png`) });
    await beer().getByRole('button', { name: 'Quitar Cerveza cremosa', exact: true }).click();
    assert.equal(await page.locator('.pos-order-entry').count(), 0, 'Remove works in new items too');
    assert.deepEqual(errors, []);
    await context.close(); console.log(`Compact order rows passed at ${width}px: layout, quantities, stock limits, notes, promotions and mocked draft save.`);
  }
} finally { await browser.close(); }
