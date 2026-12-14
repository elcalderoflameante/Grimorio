import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.INVENTORY_TEST_URL || 'http://127.0.0.1:5184';
const output = resolve('.tmp/count-area-grid'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:12px"><div id="root"></div><script type="module">import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;await import('/@vite/client');await import('/tests/fixtures/InventoryTablesHarness.tsx');</script></body></html>`;
const articles = Array.from({ length: 13 }, (_, i) => ({ id: `article-${i}`, name: i === 0 ? 'Cerveza club 850ml' : `Bebida de reserva ${i + 1}`, unitSymbol: 'un' }));
const original = { id: 'area', name: 'Bar', isActive: true, userIds: ['jessica', 'gisell', 'ashly', 'katherine'],
  rules: articles.slice(0, 12).map((a, i) => ({ articleId: a.id, warehouseId: 'main', frequency: i % 3 === 1 ? 'Weekly' : 'Daily', weekDay: i % 7 })) };
const users = ['Jessica Chicaiza', 'Gisell Pin', 'Ashly Fernandez', 'Katherine Espinosa'].map((name, i) => ({ id: original.userIds[i], name }));
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
let current;
try {
  for (const [width, height] of [[390, 844], [1024, 768], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600 }); current = page;
    let area = structuredClone(original); const writes = [], errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/__count_area*', r => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/downloads/inventory-version.json', r => r.fulfill({ json: {} }));
    await page.route('**/api/**', route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      if (req.method() !== 'GET') {
        assert.equal(req.method(), 'PUT'); assert.ok(path.endsWith('/conteos/areas/area'), 'Only area configuration can be saved');
        area = req.postDataJSON(); writes.push(structuredClone(area)); return route.fulfill({ json: area });
      }
      return route.fulfill({ json: path.endsWith('/conteos/configuracion') ? { areas: [area], users, articles, warehouses: [{ id: 'main', name: 'ECF-Principal' }] } : [] });
    });
    await page.goto(`${base}/__count_area?view=counts`);
    await page.locator('.ant-tabs-tab[data-node-key="config"] [role="tab"]').click();
    const open = async () => { await page.getByLabel('Editar area Bar', { exact: true }).click(); await page.locator('.ant-modal:visible').waitFor(); };
    await open();
    const modal = page.locator('.ant-modal:visible');
    const region = page.getByRole('region', { name: 'Articulos del area de conteo' });
    const save = async () => { await modal.locator('.ant-modal-footer .ant-btn-primary').click(); };
    assert.equal(await region.locator('tbody tr').count(), 12);
    assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert.ok(await region.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'No horizontal scrolling in article grid');
    await region.evaluate(el => { el.scrollTop = el.scrollHeight; });
    if (width >= 768) {
      const positions = await region.evaluate(el => ({ top: el.getBoundingClientRect().top, header: el.querySelector('th').getBoundingClientRect().top }));
      assert.ok(Math.abs(positions.header - positions.top) < 3, 'Column header stays visible while rows scroll');
    }
    const footer = await modal.locator('.ant-modal-footer').boundingBox();
    assert.ok(footer.y >= 0 && footer.y + footer.height <= height, 'Save and cancel remain visible');
    await region.evaluate(el => { el.scrollTop = 0; });
    await modal.screenshot({ path: resolve(output, `area-${width}.png`) });
    await save(); await modal.waitFor({ state: 'hidden' }); assert.deepEqual(writes[0], original, 'Unedited save retains all existing values');
    await open();
    const choose = async (label, text, search) => { await modal.locator('.ant-select').filter({ has: page.getByLabel(label, { exact: true }) }).click();
      if (search) await page.getByLabel(label, { exact: true }).fill(search);
      await page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').filter({ hasText: new RegExp(`^${text}$`) }).click(); };
    await choose('Frecuencia 1', 'Semanal');
    await page.getByLabel('Dia semanal 1', { exact: true }).waitFor();
    await choose('Dia semanal 1', 'Miércoles');
    await choose('Frecuencia 1', 'Diaria');
    assert.equal(await page.getByLabel('Dia semanal 1', { exact: true }).count(), 0);
    await page.getByLabel('Quitar articulo 2', { exact: true }).click();
    await modal.getByRole('button', { name: /Agregar artículo/ }).click();
    await save();
    await modal.locator('.ant-form-item-has-error').first().waitFor();
    assert.equal(writes.length, 1, 'Required article and warehouse still block invalid saves');
    await choose('Articulo y unidad 12', 'Bebida de reserva 13 (un)'.replace(/[()]/g, '\\$&'), 'Bebida de reserva 13');
    await choose('Bodega 12', 'ECF-Principal');
    await save(); await modal.waitFor({ state: 'hidden' });
    const expected = structuredClone(original); expected.rules[0].weekDay = 3; expected.rules.splice(1, 1);
    expected.rules.push({ articleId: 'article-12', warehouseId: 'main', frequency: 'Daily', weekDay: 1 });
    assert.deepEqual(writes[1], expected, 'Add/remove/toggle sends only intended rule changes');
    assert.deepEqual(errors, []);
    console.log(`Count area ${width}px passed: compact layout, sticky header/footer, unchanged saves, daily/weekly values, required validation and row editing.`);
    await page.close();
  }
} catch (error) {
  if (current && !current.isClosed()) { await current.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }); console.error((await current.locator('body').innerText()).slice(0, 3500)); }
  throw error;
} finally { await browser.close(); }
