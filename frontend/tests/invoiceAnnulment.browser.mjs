import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.INVOICE_ANNULMENT_TEST_URL || 'http://127.0.0.1:5185';
const output = resolve('.tmp/invoice-annulment'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:16px"><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type; window.__vite_plugin_react_preamble_installed__ = true;
await import('/@vite/client'); await import('/tests/fixtures/InvoiceAnnulmentHarness.tsx');</script></body></html>`;
const doc = { id: 'doc-1', orderPaymentId: 'payment-1', orderNumber: 203, claveAcceso: '1'.repeat(49), numeroFactura: '001-003-000000063',
  status: 'Authorized', importeTotal: 97.50, totalSinImpuestos: 84.80, totalIva: 12.70, environment: '2',
  createdAt: '2026-12-17T20:00:00Z', retryCount: 0, emailStatus: 'Sent', emailRetryCount: 1,
  emailRecipient: 'checks@checks.invalid', hasRide: true, hasXml: true };
const preview = { amount: 97.50, cashSessionId: 'session', cashRegisterName: 'ECF-Principal', stockMovementCount: 4,
  methods: [{ name: 'Efectivo', amount: 47.50 }, { name: 'Tarjeta', amount: 50 }] };
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    let scenario = 'success', applied = false, requests = [];
    await page.route('**/fixture-invoice-annulment**', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      if (path.endsWith('/anulacion')) {
        if (request.method() === 'GET') return route.fulfill(scenario === 'closed'
          ? { status: 400, json: { message: 'Solo se permite regularizar mientras la caja original siga abierta.' } }
          : { json: preview });
        requests.push(request.postDataJSON());
        if (scenario === 'retry' && requests.length === 1) return route.abort('failed');
        if (scenario === 'race') return route.fulfill({ status: 400, json: { message: 'La caja original ya esta cerrada.' } });
        applied = true;
        return route.fulfill({ json: { ...preview, requestId: requests.at(-1).requestId } });
      }
      if (path.endsWith('/documentos')) return route.fulfill({ json: [{ ...doc, status: applied ? 'Cancelled' : 'Authorized' }] });
      return route.fulfill({ json: [] });
    });
    const open = () => page.getByRole('button', { name: 'Registrar anulacion realizada en el SRI', exact: true });
    const save = () => page.locator('.ant-modal-footer .ant-btn-primary');
    async function fill() {
      await page.getByLabel('Referencia de la anulacion en el SRI', { exact: true }).fill('Confirmacion SRI de prueba');
      await page.getByLabel('Motivo', { exact: true }).fill('Se facturo por error una mesa equivocada');
    }
    await page.goto(`${base}/fixture-invoice-annulment`); await open().click();
    await page.getByText('ECF-Principal', { exact: true }).waitFor();
    await save().click(); assert.equal(requests.length, 0, 'Empty form cannot annul');
    await fill(); await save().click(); assert.equal(requests.length, 0, 'Explicit confirmation is mandatory');
    await page.getByRole('checkbox').check();
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(output, `confirmation-${width}.png`) });
    const box = await page.getByRole('dialog').boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1, 'Modal fits viewport width');
    await save().click();
    await page.getByText('Anulado', { exact: true }).waitFor();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].sriAnnulmentConfirmed, true);
    assert.match(requests[0].requestId, /^[\da-f-]{36}$/i);
    assert.equal(await open().count(), 0, 'Cancelled invoice cannot be annulled again');

    scenario = 'retry'; applied = false; requests = [];
    await page.goto(`${base}/fixture-invoice-annulment`); await open().click(); await fill();
    await page.getByRole('checkbox').check(); await save().click();
    await page.getByRole('alert').filter({ hasText: 'No se pudo registrar' }).waitFor();
    await save().click(); await page.getByText('Anulado', { exact: true }).waitFor();
    assert.deepEqual(requests[0], requests[1], 'Network retry retains idempotent payload');

    scenario = 'closed'; applied = false; requests = [];
    await page.goto(`${base}/fixture-invoice-annulment`); await open().click();
    await page.getByText('Solo se permite regularizar mientras la caja original siga abierta.', { exact: true }).waitFor();
    assert.ok(await save().isDisabled(), 'Closed cash session blocks confirmation');
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click(); assert.equal(requests.length, 0);

    scenario = 'race';
    await open().click(); await fill(); await page.getByRole('checkbox').check(); await save().click();
    await page.getByText('La caja original ya esta cerrada.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('dialog').count(), 1, 'Execution validation stays visible');
    await page.goto(`${base}/fixture-invoice-annulment?role=cashier`);
    await page.getByText('Autorizado', { exact: true }).waitFor();
    assert.equal(await open().count(), 0, 'Cashier does not see admin action');
    assert.deepEqual(errors, []);
    await context.close(); console.log(`Invoice annulment browser checks passed at ${width}px.`);
  }
} finally { await browser.close(); }
