import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.SALES_TEST_URL || 'http://127.0.0.1:5184';
const output = resolve('.tmp/sales-history-pagination'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0}#root{margin-left:250px;padding:24px;min-width:0}@media(max-width:767px){#root{margin-left:0;padding:12px}}</style></head><body><div id="root"></div>
<script type="module">import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;
window.__vite_plugin_react_preamble_installed__=true;await import('/@vite/client');await import('/tests/fixtures/SalesHistoryHarness.tsx');</script></body></html>`;
const payments = Array.from({ length: 251 }, (_, index) => {
  const n = index + 1;
  return { id: `payment-${n}`, orderId: `order-${n}`, orderNumber: n, orderAmount: 10,
    paidAt: new Date(Date.parse('2026-11-01T05:00:00Z') + n * 60000).toISOString(), orderType: 'Takeout',
    documentType: n % 2 === 0 ? 'Factura' : 'NotaDeVenta', cashierId: n === 1 ? 'old-cashier' : 'main-cashier',
    cashierName: n === 1 ? 'Cajero anterior' : 'Jessica', cashRegisterId: n === 1 ? 'old-register' : 'main-register',
    cashRegisterName: n === 1 ? 'Caja anterior' : 'Principal', items: [],
    lines: [{ id: `cash-${n}`, methodId: 'cash', methodName: 'Efectivo', methodColor: '#008000', netAmount: 3, amountTendered: 5, change: 2 },
      { id: `card-${n}`, methodId: 'card', methodName: 'Tarjeta', methodColor: '#123456', netAmount: 7, amountTendered: 7, change: 0 }] };
});
const cashiers = [{ id: 'old-cashier', label: 'Cajero anterior' }, { id: 'main-cashier', label: 'Jessica' }];
const registers = [{ id: 'old-register', label: 'Caja anterior' }, { id: 'main-register', label: 'Principal' }];
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
let currentPage, currentReads;
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 950 } }); currentPage = page;
    await page.clock.setFixedTime(new Date('2026-11-01T18:00:00Z'));
    const reads = [], writes = [], errors = []; let fail = false, slowInvoices = false;
    currentReads = reads;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/__sales_history', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', async route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() !== 'GET') writes.push(request.url());
      assert.equal(request.method(), 'GET', 'History never writes data');
      assert.ok(url.pathname.endsWith('/cash/ventas/paged'), 'Uses new endpoint, not legacy capped list');
      const params = Object.fromEntries(url.searchParams); reads.push(params);
      if (fail) return route.fulfill({ status: 500, json: { message: 'Fallo simulado de consulta' } });
      let rows = payments.filter(p => (!params.from || p.paidAt >= params.from) && (!params.to || p.paidAt <= params.to));
      rows = rows.filter(p => (!params.cashRegisterId || p.cashRegisterId === params.cashRegisterId)
        && (!params.cashierId || p.cashierId === params.cashierId) && (!params.documentType || p.documentType === params.documentType));
      const methods = new Map();
      for (const p of rows) for (const l of p.lines) {
        const value = methods.get(l.methodId) || { methodId: l.methodId, name: l.methodName, color: l.methodColor, total: 0 };
        value.total += l.amountTendered - l.change; methods.set(l.methodId, value);
      }
      const size = Number(params.pageSize), start = (Number(params.page) - 1) * size;
      const result = { totalCount: rows.length, totalAmount: rows.length * 10, cashiers, registers, methodTotals: [...methods.values()],
        items: rows.toReversed().slice(start, start + size) };
      if (slowInvoices && params.documentType === 'Factura') await new Promise(r => setTimeout(r, 1000));
      try { await route.fulfill({ json: result }); } catch { /* Request may have been cancelled by a newer filter. */ }
    });
    const summary = async (count, amount) => page.waitForFunction(({ count, amount }) => {
      const value = title => { const box = [...document.querySelectorAll('.ant-statistic')].find(el => el.querySelector('.ant-statistic-title')?.textContent === title);
        return Number(box?.querySelector('.ant-statistic-content-value')?.textContent.replaceAll(',', '')); };
      return value('Transacciones') === count && value('Total cobrado') === amount;
    }, { count, amount });
    const select = async (label, text) => { await page.getByLabel(label, { exact: true }).click(); await page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').filter({ hasText: new RegExp(`^${text}$`) }).click(); };
    await page.goto(`${base}/__sales_history`); await summary(251, 2510);
    const dates = page.locator('.ant-picker input');
    const monthResponse = page.waitForResponse(response => response.url().includes('/cash/ventas/paged') && response.url().includes('2026-12-01'));
    await dates.nth(1).click();
    await page.locator('.ant-picker-dropdown:visible [title="2026-11-30"] .ant-picker-cell-inner').first().click();
    await page.getByRole('heading', { name: 'Ventas del restaurante' }).click();
    await monthResponse;
    await summary(251, 2510);
    assert.equal(reads.at(-1).from, '2026-11-01T05:00:00.000Z');
    assert.equal(reads.at(-1).to, '2026-12-01T04:59:59.999Z');
    assert.equal(await page.locator('tr[data-row-key]').count(), 25);
    await page.locator('.ant-pagination-item-11').click();
    await page.getByText('#1', { exact: true }).waitFor(); await summary(251, 2510);
    assert.equal(reads.at(-1).page, '11'); assert.equal(await page.locator('tr[data-row-key]').count(), 1);
    await select('Filtrar ventas por caja', 'Caja anterior'); await summary(1, 10);
    assert.equal(reads.at(-1).page, '1'); assert.equal(reads.at(-1).cashRegisterId, 'old-register');
    await page.locator('.ant-select').filter({ has: page.getByLabel('Filtrar ventas por caja', { exact: true }) }).hover();
    await page.locator('.ant-select').filter({ has: page.getByLabel('Filtrar ventas por caja', { exact: true }) }).locator('.ant-select-clear').click();
    await summary(251, 2510);
    await select('Filtrar ventas por cajero', 'Cajero anterior'); await summary(1, 10);
    assert.equal(reads.at(-1).cashierId, 'old-cashier');
    const cashier = page.locator('.ant-select').filter({ has: page.getByLabel('Filtrar ventas por cajero', { exact: true }) });
    await cashier.hover(); await cashier.locator('.ant-select-clear').click(); await summary(251, 2510);
    slowInvoices = true;
    const invoiceRequest = page.waitForRequest(request => new URL(request.url()).searchParams.get('documentType') === 'Factura');
    await select('Filtrar ventas por documento', 'Factura');
    await invoiceRequest;
    await select('Filtrar ventas por documento', 'Nota de venta'); await summary(126, 1260);
    await page.waitForTimeout(1200); await summary(126, 1260);
    assert.equal(reads.at(-1).documentType, 'NotaDeVenta');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'No page-level horizontal overflow');
    await page.screenshot({ path: resolve(output, `sales-${width}.png`), fullPage: true });
    fail = true; await page.getByRole('button', { name: /Actualizar/ }).click();
    await page.getByText('No se pudieron cargar las ventas', { exact: true }).waitFor();
    await summary(0, 0); assert.equal(await page.locator('tr[data-row-key]').count(), 0);
    assert.deepEqual(writes, []); assert.deepEqual(errors, []);
    console.log(`Sales ${width}px passed: complete totals, month timezone, oldest page, server filters, stale response protection and error state.`);
    await page.close();
  }
} catch (error) {
  console.error(currentReads);
  if (currentPage && !currentPage.isClosed()) { await currentPage.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }); console.error((await currentPage.locator('body').innerText()).slice(0, 3500)); }
  throw error;
} finally { await browser.close(); }
