import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.DELIVERY_TEST_URL || 'http://127.0.0.1:5184';
const output = resolve('.tmp/delivery-expense-errors'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:16px"><div id="root"></div><script type="module">import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;await import('/@vite/client');await import('/tests/fixtures/DeliveryExpenseHarness.tsx');</script></body></html>`;
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
let current;
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } }); current = page;
    const errors = [], expenses = [], reads = []; let session = 'open', duplicate = false;
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/__delivery_expense*', r => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      if (req.method() === 'POST') {
        assert.ok(path.endsWith('/finance/expenses'), 'Only expense is created, never a customer charge');
        const data = req.postDataJSON(); expenses.push(data);
        return duplicate ? route.fulfill({ status: 400, json: { message: 'Este pedido ya tiene un gasto de motorizado.' } })
          : route.fulfill({ json: { ...data, id: 'expense', status: 'Registered' } });
      }
      assert.equal(req.method(), 'GET'); reads.push(path);
      if (path.endsWith('/expenses/catalogs')) return route.fulfill({ json: { costCenters: [{ id: 'center', name: 'Domicilios' }],
        categories: [{ id: 'category', name: 'Motorizados' }], paymentMethods: [
          { id: 'cash', name: 'Efectivo', isCash: true, purpose: 'Standard' },
          { id: 'transfer', name: 'Transferencia', isCash: false, purpose: 'Standard' }] } });
      assert.ok(path.endsWith('/cash/sesion-activa'), 'No finance configuration permission required');
      if (session === 'none') return route.fulfill({ status: 404, body: '' });
      if (session === 'error') return route.fulfill({ status: 503, json: { message: 'No se pudo consultar la caja' } });
      return route.fulfill({ json: { id: 'own-session' } });
    });
    const modal = page.locator('.ant-modal:visible');
    const choose = async (label, text) => {
      await modal.locator('.ant-select').filter({ has: page.getByLabel(label, { exact: true }) }).click();
      await page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').filter({ hasText: new RegExp(`^${text}$`) }).click();
    };
    const open = async () => { await page.getByRole('button', { name: 'Pago al motorizado', exact: true }).click(); await modal.waitFor(); };
    const fill = async (method = 'Efectivo') => {
      await modal.getByLabel('Valor real pagado al motorizado', { exact: true }).fill('2.50');
      await choose('Centro de costo', 'Domicilios'); await choose('Categoria del gasto', 'Motorizados'); await choose('Medio de pago', method);
    };
    const save = async () => modal.locator('.ant-modal-footer .ant-btn-primary').click();
    await page.goto(`${base}/__delivery_expense`); await open(); await fill();
    await modal.screenshot({ path: resolve(output, `courier-${width}.png`) });
    await save(); await modal.waitFor({ state: 'hidden' });
    assert.equal(expenses[0].amount, 2.5); assert.equal(expenses[0].cashSessionId, 'own-session'); assert.equal(expenses[0].deliveryOrderId, 'delivery');
    duplicate = true; await open(); await fill(); await save();
    await page.getByText('Este pedido ya tiene un gasto de motorizado.', { exact: true }).waitFor();
    assert.equal(Number(await modal.getByLabel('Valor real pagado al motorizado', { exact: true }).inputValue()), 2.5, 'Rejected save retains entered value');
    await modal.getByRole('button', { name: 'Cancelar', exact: true }).click(); await modal.waitFor({ state: 'hidden' });
    duplicate = false; session = 'none'; await open(); await fill();
    await modal.getByText('Debes abrir tu caja para registrar el pago en efectivo.', { exact: true }).waitFor();
    assert.ok(await modal.locator('.ant-modal-footer .ant-btn-primary').isDisabled()); assert.equal(expenses.length, 2);
    await choose('Medio de pago', 'Transferencia'); await save(); await modal.waitFor({ state: 'hidden' });
    assert.equal(expenses[2].paymentMethodConfigId, 'transfer'); assert.equal(expenses[2].cashSessionId, undefined);
    session = 'error'; await page.getByRole('button', { name: 'Pago al motorizado', exact: true }).click();
    await page.getByText('No se pudo consultar la caja', { exact: true }).waitFor();
    assert.equal(await modal.count(), 0, 'Session failure is not silently treated as no open session');
    const before = reads.filter(path => path.endsWith('/cash/sesion-activa')).length;
    await page.goto(`${base}/__delivery_expense?noview`); await open(); await fill('Transferencia'); await save(); await modal.waitFor({ state: 'hidden' });
    assert.equal(reads.filter(path => path.endsWith('/cash/sesion-activa')).length, before, 'User without cash-view can still record noncash expense');
    assert.equal(expenses[3].cashSessionId, undefined); assert.deepEqual(errors, []);
    console.log(`Courier ${width}px passed: cash payment, duplicate message, missing session guard, transfer, network failure and limited permissions.`);
    await page.close();
  }
} catch (e) {
  if (current && !current.isClosed()) { await current.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }); console.error((await current.locator('body').innerText()).slice(0, 3000)); }
  throw e;
} finally { await browser.close(); }
