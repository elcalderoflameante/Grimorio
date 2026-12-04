import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.EMPLOYEE_TEST_URL || 'http://127.0.0.1:5180';
const output = resolve('.tmp/employee-uniforms'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
await import('/@vite/client');await import('/tests/fixtures/EmployeeUniformsHarness.tsx');</script></body></html>`;
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
 for (const width of [390, 1440]) {
  const page = await browser.newPage({ viewport: { width, height: 1000 }, acceptDownloads: true });
  const errors = [], requests = []; let loseResponse = false, inactive = false;
  const deliveries = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/__uniforms*', r => r.fulfill({ contentType: 'text/html', body: html }));
  const history = () => {
    const items = deliveries.filter(d => !d.cancelledAt).flatMap(d => d.items);
    return { employeeId: 'staff', employeeName: 'Maria Checks', employeeIsActive: !inactive, branchName: 'El Caldero Flameante',
      deliveredQuantity: items.reduce((n, i) => n + i.quantity, 0), returnedQuantity: items.reduce((n, i) => n + i.returnedQuantity, 0),
      inPossessionQuantity: items.reduce((n, i) => n + i.remainingQuantity, 0), pendingReturnQuantity: items.filter(i => i.requiresReturn).reduce((n, i) => n + i.remainingQuantity, 0), deliveries };
  };
  await page.route('**/api/**', async route => {
    const r = route.request(), path = new URL(r.url()).pathname;
    if (r.method() === 'GET' && path.endsWith('/uniforms')) return route.fulfill({ json: history() });
    assert.equal(r.method(), 'POST', 'No live writes'); const data = r.postDataJSON(); requests.push(data);
    let result;
    if (path.endsWith('/deliveries')) {
      result = deliveries.find(d => d.requestId === data.requestId);
      if (!result) { result = { ...data, id: `delivery-${deliveries.length}`, employeeName: 'Maria Checks', employeeIdentification: '1712345678', deliveredByName: 'Admin Checks',
        registeredAt: new Date().toISOString(), items: data.items.map((i, n) => ({ ...i, id: `item-${deliveries.length}-${n}`, lineNumber: n, returnedQuantity: 0, remainingQuantity: i.quantity, returns: [] })) }; deliveries.unshift(result); }
    } else if (path.endsWith('/returns')) {
      const item = deliveries.flatMap(d => d.items).find(i => path.includes(`/items/${i.id}/`)); assert.ok(item);
      result = { ...data, id: 'return-1', receivedByName: 'Admin Checks', registeredAt: new Date().toISOString() };
      item.returns.push(result); item.returnedQuantity += data.quantity; item.remainingQuantity -= data.quantity;
    } else if (path.endsWith('/cancel')) {
      result = deliveries.find(d => path.includes(`/${d.id}/`)); assert.ok(result);
      result.cancelledAt = new Date().toISOString(); result.cancelledByName = 'Admin Checks'; result.cancellationReason = data.reason;
      result.items.forEach(i => { i.remainingQuantity = 0; });
    } else throw new Error(path);
    if (loseResponse) { loseResponse = false; return route.abort('failed'); }
    return route.fulfill({ json: result });
  });
  await page.goto(`${base}/__uniforms`);
  await page.getByText('Sin entregas registradas', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Nueva entrega', exact: true }).click();
  await page.locator('#uniform_delivery_items_0_garment').fill('Camisa');
  await page.locator('#uniform_delivery_items_0_size').fill('M');
  await page.locator('#uniform_delivery_items_0_quantity').fill('2');
  await page.getByRole('button', { name: 'Agregar prenda', exact: true }).click();
  await page.locator('#uniform_delivery_items_1_garment').fill('Delantal de cocina');
  await page.locator('#uniform_delivery_items_1_notes').fill('Costura lateral reparada');
  await page.locator('#uniform_delivery_items_1_usageState').press('ArrowDown');
  await page.getByText('Usado', { exact: true }).last().click();
  await page.locator('#uniform_delivery_items_1_condition').press('ArrowDown');
  await page.getByText('Regular', { exact: true }).last().click();
  await page.getByRole('dialog').screenshot({ path: resolve(output, `delivery-${width}.png`) });
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(requests[0].items.length, 2); assert.equal(requests[0].items[1].condition, 'Fair');
  await page.getByRole('button', { name: 'Devolver Camisa', exact: true }).click();
  await page.locator('#uniform_return_quantity').fill('1');
  await page.locator('#uniform_return_notes').fill('Se devuelve una camisa usada');
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByText('Devoluciones (1)', { exact: true }).click();
  await page.getByText('Admin Checks - Se devuelve una camisa usada', { exact: true }).waitFor();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar acta de entrega', exact: true }).click();
  const download = await downloadPromise; const pdfPath = resolve(output, `acta-${width}.pdf`); await download.saveAs(pdfPath);
  const pdf = readFileSync(pdfPath).toString('latin1'); assert.ok(pdf.startsWith('%PDF')); assert.ok(pdf.includes('ACTA DE ENTREGA')); assert.ok(pdf.includes('Firma del empleado'));
  await page.screenshot({ path: resolve(output, `history-${width}.png`), fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow');
  loseResponse = true;
  await page.getByRole('button', { name: 'Nueva entrega', exact: true }).click();
  await page.locator('#uniform_delivery_items_0_garment').fill('Gorro');
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await page.getByText('Se conservaran los mismos datos e identificador al reintentar.', { exact: true }).waitFor();
  await page.waitForTimeout(400);
  await page.reload();
  await page.getByRole('button', { name: 'Verificar / reintentar', exact: true }).waitFor();
  assert.ok(await page.locator('#uniform_delivery_items_0_garment').isDisabled());
  await page.getByRole('button', { name: 'Verificar / reintentar', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(requests.at(-1), requests.at(-2), 'Ambiguous request keeps exact id and payload after reload'); assert.equal(deliveries.length, 2);
  await page.getByRole('button', { name: 'Anular entrega', exact: true }).click();
  await page.locator('#uniform_cancel_reason').fill('Se registro por error');
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' }); await page.getByText('Anulada', { exact: true }).waitFor();
  inactive = true; await page.getByRole('button', { name: 'Actualizar uniformes', exact: true }).click();
  await page.getByText(/Empleado inactivo\. Pendientes/).waitFor(); assert.ok(await page.getByRole('button', { name: 'Nueva entrega', exact: true }).isDisabled());
  assert.equal(await page.getByRole('button', { name: 'Devolver Camisa', exact: true }).count(), 1);
  await page.goto(`${base}/__uniforms?readonly=1`);
  await page.getByText('Camisa (M)', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Nueva entrega', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Devolver Camisa', exact: true }).count(), 0);
  assert.deepEqual(errors, []);
  console.log(`Uniforms ${width}px: delivery, partial return, PDF, offline retry, cancellation and permissions passed (intercepted requests).`);
  await page.close();
 }
} finally { await browser.close(); }
