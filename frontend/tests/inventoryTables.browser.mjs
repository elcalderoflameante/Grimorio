import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.INVENTORY_TEST_URL || 'http://127.0.0.1:5174';
const output = resolve('.tmp/inventory-tables');
mkdirSync(output, { recursive: true });
const articles = [
  { id: 'lettuce', name: 'Lechuga crespa fresca para ensaladas y hamburguesas', type: 'Ingredient', internalCode: 'VER-001', totalStock: -70, minStock: 200, lowStock: true, allowNegativeStock: true },
  { id: 'soda', name: 'Gaseosa personal sin azucar de 400 ml', type: 'FinishedProduct', internalCode: 'BEB-001', totalStock: 124, minStock: 10, lowStock: false },
].map(a => ({ ...a, categoryId: 'ingredients', categoryName: 'Materia prima y bebidas', baseUnitId: 'g', baseUnitName: 'Gramo', baseUnitSymbol: a.id === 'soda' ? 'un' : 'g', stockAlertActive: true, isActive: true }));
const stock = articles.map(a => ({ articleId: a.id, articleName: a.name, type: a.type, categoryName: a.categoryName, internalCode: a.internalCode,
  warehouseId: 'main', warehouseName: 'ECF Principal', quantity: a.totalStock, minStock: a.minStock,
  reservedQuantity: a.id === 'soda' ? 4 : 0, availableQuantity: a.id === 'soda' ? 120 : -70,
  unitSymbol: a.baseUnitSymbol, lowStock: a.lowStock, lastUpdatedAt: '2026-11-24T17:26:00Z' }));
const movements = [{ id: 'movement', articleId: 'lettuce', articleName: articles[0].name, warehouseId: 'main', warehouseName: 'ECF Principal',
  type: 'ManualExit', quantity: 200, unitSymbol: 'g', baseQuantity: -200, baseUnitSymbol: 'g', stockBefore: 130, stockAfter: -70,
  unitCost: 0.0025, totalCost: 0.5, reference: 'Salida para ensaladas del turno de cocina', notes: 'Cantidad aproximada pendiente de verificar en el conteo fisico', movedAt: '2026-11-24T17:26:00Z' }];
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:16px;background:#fffaf0"><div id="root"></div>
<script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
window.__vite_plugin_react_preamble_installed__ = true;
await import('/@vite/client');
await import('/tests/fixtures/InventoryTablesHarness.tsx');
</script></body></html>`;
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
  for (const width of [390, 1060, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [], writes = [], queries = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/__inventory_tables*', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() !== 'GET') { writes.push(request.url()); return route.abort(); }
      queries.push(url);
      const path = url.pathname;
      if (path.endsWith('/articulos')) return route.fulfill({ json: articles });
      if (path.endsWith('/stock')) return route.fulfill({ json: stock });
      if (path.endsWith('/movimientos')) return route.fulfill({ json: movements });
      if (path.endsWith('/bodegas')) return route.fulfill({ json: [{ id: 'main', name: 'ECF Principal' }] });
      if (path.endsWith('/categorias')) return route.fulfill({ json: [{ id: 'ingredients', name: 'Materia prima y bebidas' }] });
      if (path.endsWith('/unidades')) return route.fulfill({ json: [{ id: 'g', name: 'Gramo', symbol: 'g' }] });
      return route.fulfill({ json: [] });
    });
    for (const view of ['articles', 'stock', 'movements']) {
      await page.goto(`${base}/__inventory_tables?view=${view}`);
      await page.locator('tr[data-row-key]').first().waitFor();
      const table = page.locator('.inventory-table');
      await table.screenshot({ path: resolve(output, `${view}-${width}.png`) });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${view}: page must not scroll horizontally`);
      const overflow = await table.locator('.ant-table-content').evaluate(el => el.scrollWidth - el.clientWidth);
      if (width >= 1060) assert.ok(overflow <= 1, `${view}: unnecessary desktop scroll ${overflow}`);
      const row = table.locator('tr[data-row-key]').first();
      assert.ok((await row.innerText()).includes(articles[0].name));
      if (view !== 'movements') {
        await page.getByLabel('Buscar articulos por nombre o codigo', { exact: true }).fill('Gaseosa');
        assert.equal(await table.locator('tr[data-row-key]').count(), 1);
        assert.ok((await table.innerText()).includes(articles[1].name));
        await page.getByLabel('Buscar articulos por nombre o codigo', { exact: true }).fill('');
        assert.equal(await table.locator('tr[data-row-key]').count(), 2);
      }
      if (view === 'articles') {
        await page.getByRole('button', { name: `Editar ${articles[0].name}`, exact: true }).click();
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        assert.equal(await page.locator('#allowNegativeStock').getAttribute('aria-checked'), 'true');
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
      }
      if (view === 'stock') {
        assert.match(await row.innerText(), /-70 g/);
        const numeric = await table.locator('td.inventory-quantity').evaluateAll(cells => cells.every(el => getComputedStyle(el).textAlign === 'right'));
        assert.ok(numeric, 'Quantities aligned right');
      }
      if (view === 'movements') {
        assert.ok((await row.innerText()).includes(movements[0].notes));
        assert.match(await row.innerText(), /130 g/);
        assert.match(await row.innerText(), /-70 g/);
        await page.getByRole('combobox', { name: 'Filtrar por tipo', exact: true }).click();
        const filtered = page.waitForResponse(response => response.url().includes('type=ManualExit'));
        await page.getByText('Salida manual', { exact: true }).last().click();
        await filtered;
        assert.ok(queries.some(url => url.searchParams.get('type') === 'ManualExit'));
      }
      assert.deepEqual(errors, []);
      assert.deepEqual(writes, [], 'No writes to inventory');
      console.log(`${view} ${width}px: layout, readable names and existing controls passed; no writes.`);
    }
    await page.close();
  }
} finally { await browser.close(); }
