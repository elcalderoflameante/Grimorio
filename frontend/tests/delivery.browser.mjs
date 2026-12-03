import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(resolve('.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.DELIVERY_TEST_URL || 'http://127.0.0.1:5177';
const output = resolve('.tmp/delivery-browser');
mkdirSync(output, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:12px"><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
window.__vite_plugin_react_preamble_installed__ = true;
await import('/@vite/client'); await import('/tests/fixtures/PaymentContextHarness.tsx');
</script></body></html>`;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(90000);
    const errors = [], expenses = [], charges = [];
    page.on('pageerror', e => { errors.push(e.message); console.error(e.stack); });
    let order = { id: 'fixture', number: 597, type: 'Delivery', status: 'Ready',
      deliveryAddress: 'Direccion de pruebas', deliveryFee: 3, deliveryTaxPercentage: 15,
      subtotal: 26, discountTotal: 0, total: 26, taxAmount: 3.39, taxableBase15: 22.61,
      taxableBase0: 0, taxableBaseExempt: 0, iva15: 3.39, ice: 0, createdAt: '2026-12-01T18:00:00Z',
      items: [{ id: 'dish', menuItemId: 'menu', itemName: 'Plato de pruebas', quantity: 2,
        status: 'Ready', unitPrice: 11.5, totalPrice: 23, discountAmount: 0, modifierSelections: [] }] };
    await page.route('**/__delivery_check*', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      if (request.method() === 'PUT' && path.endsWith('/domicilio')) {
        const data = request.postDataJSON(); charges.push(data);
        order = { ...order, deliveryFee: data.amount, total: 23 + data.amount, subtotal: 23 + data.amount };
        return route.fulfill({ json: order });
      }
      if (request.method() === 'POST' && path.endsWith('/finance/expenses')) {
        const data = request.postDataJSON(); expenses.push(data);
        return route.fulfill({ json: { ...data, id: 'expense', status: 'Registered' } });
      }
      assert.equal(request.method(), 'GET', `Unexpected write: ${path}`);
      if (path.endsWith('/pos/ordenes/fixture')) return route.fulfill({ json: order });
      if (path.endsWith('/sesion-activa')) return route.fulfill({ json: { id: 'session' } });
      if (path.endsWith('/metodos-pago')) return route.fulfill({ json: [
        { id: 'cash', name: 'Efectivo', isCash: true, isActive: true, purpose: 'Standard' },
        { id: 'transfer', name: 'Transferencia', isActive: true, purpose: 'Standard' },
      ] });
      if (path.includes('tax-rates') || path.includes('tarifas')) return route.fulfill({ json: [
        { id: 'tax', name: 'IVA 15%', percentage: 15, sriCode: '4', isDefault: true, isActive: true },
      ] });
      if (path.endsWith('/cost-centers')) return route.fulfill({ json: [{ id: 'center', name: 'Domicilios', isActive: true }] });
      if (path.endsWith('/expenses/catalogs')) return route.fulfill({ json: {
        costCenters: [{ id: 'center', name: 'Domicilios', isActive: true }],
        categories: [{ id: 'category', name: 'Motorizados', isActive: true }],
        paymentMethods: [{ id: 'cash', name: 'Efectivo', isCash: true, isActive: true, purpose: 'Standard' }],
      } });
      if (path.endsWith('/expense-categories')) return route.fulfill({ json: [{ id: 'category', name: 'Motorizados', isActive: true }] });
      return route.fulfill({ json: [] });
    });
    await page.goto(`${base}/__delivery_check`);
    await page.getByText('Orden #597', { exact: true }).waitFor();
    await page.screenshot({ path: resolve(output, `order-${width}.png`), fullPage: true });
    await page.getByRole('button', { name: 'Domicilio', exact: true }).click();
    let modal = page.getByRole('dialog');
    await modal.getByLabel('Valor final del domicilio (IVA incluido)').fill('4');
    await modal.screenshot({ path: resolve(output, `charge-${width}.png`) });
    await modal.getByRole('button', { name: 'Guardar', exact: true }).click();
    await modal.waitFor({ state: 'hidden' });
    assert.deepEqual(charges, [{ amount: 4, taxRateId: 'tax' }]);
    await page.getByRole('button', { name: 'Cobrar', exact: true }).click();
    modal = page.locator('.order-payment-modal');
    assert.equal(await modal.getByLabel('Saldo pendiente', { exact: true }).innerText(), '$27.00');
    await modal.getByRole('tab', { name: /Cuenta dividida/ }).click();
    await modal.getByRole('checkbox', { name: 'Domicilio: $4.00', exact: true }).check();
    assert.equal(await modal.getByLabel('Subtotal de Cliente 1', { exact: true }).innerText(), '$4.00');
    await modal.getByRole('checkbox', { name: 'Seleccionar Plato de pruebas', exact: true }).check();
    assert.equal(await modal.getByLabel('Subtotal de Cliente 1', { exact: true }).innerText(), '$27.00');
    await modal.getByRole('button', { name: 'Agregar cliente', exact: true }).click();
    assert.ok(await modal.getByRole('checkbox', { name: /Domicilio:.*asignado/ }).isDisabled());
    await modal.screenshot({ path: resolve(output, `split-${width}.png`) });
    await modal.locator('.ant-modal-close').click();
    await page.getByRole('button', { name: 'Pago al motorizado', exact: true }).click();
    modal = page.getByRole('dialog');
    await modal.getByLabel('Valor real pagado al motorizado').fill('2.50');
    for (const [label, value] of [['Centro de costo', 'Domicilios'], ['Categoria del gasto', 'Motorizados'], ['Medio de pago', 'Efectivo']]) {
      await modal.getByLabel(label, { exact: true }).press('ArrowDown');
      await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: value }).click();
      await page.locator('.ant-select-dropdown:visible').waitFor({ state: 'hidden' });
    }
    const bounds = await modal.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= 901,
      `Courier dialog fits viewport: ${JSON.stringify(bounds)}`);
    await modal.screenshot({ path: resolve(output, `expense-${width}.png`) });
    await modal.getByRole('button', { name: 'Guardar', exact: true }).click();
    await modal.waitFor({ state: 'hidden' });
    assert.equal(expenses.length, 1);
    assert.equal(expenses[0].deliveryOrderId, 'fixture');
    assert.equal(expenses[0].amount, 2.50);
    assert.equal(expenses[0].cashSessionId, 'session');
    assert.equal(expenses[0].paymentMethodConfigId, 'cash');
    assert.deepEqual(errors, []);
    console.log(`Delivery ${width}px: charge, split allocation, courier expense and screenshots passed; all API calls mocked.`);
    await page.close();
  }
} finally { await browser.close(); }
