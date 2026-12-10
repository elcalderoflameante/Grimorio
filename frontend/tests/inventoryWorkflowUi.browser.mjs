import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.INVENTORY_TEST_URL || 'http://127.0.0.1:5184';
const output = resolve('.tmp/inventory-workflow-ui'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#f3eadc}#root{margin-left:250px;padding:24px;min-width:0}@media(max-width:767px){#root{margin-left:0;padding:12px}}</style></head>
<body><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
await import('/@vite/client');await import('/tests/fixtures/InventoryTablesHarness.tsx');</script></body></html>`;
const units = [{ id: 'g', name: 'Gramo', symbol: 'g' }, { id: 'kg', name: 'Kilogramo', symbol: 'kg' }];
const warehouses = [{ id: 'main', name: 'ECF Principal', description: 'Bodega de cocina', location: 'Planta baja', isActive: true }];
const categories = [{ id: 'category', name: 'Vegetales', description: 'Verduras frescas', color: '#28743b', totalArticles: 3 }];
const articles = [{ id: 'lettuce', name: 'Lechuga crespa para ensaladas', type: 'Ingredient', internalCode: 'VER-001', totalStock: -0.0001 },
  { id: 'sauce', name: 'Salsa de la casa', type: 'ElaboratedProduct', internalCode: 'ELA-001', totalStock: .004 }]
  .map(a => ({ ...a, baseUnitId: 'g', baseUnitSymbol: 'g', categoryId: 'category', categoryName: 'Vegetales', minStock: 1, isActive: true, lowStock: true, allowNegativeStock: a.id === 'lettuce' }));
const stock = articles.map(a => ({ articleId: a.id, articleName: a.name, internalCode: a.internalCode, type: a.type, categoryName: a.categoryName,
  warehouseId: 'main', warehouseName: 'ECF Principal', quantity: a.totalStock, unitSymbol: 'g', reservedQuantity: a.id === 'sauce' ? .01 : 0,
  availableQuantity: a.id === 'sauce' ? -.006 : a.totalStock, lowStock: true, minStock: 1, lastUpdatedAt: '2026-12-09T17:00:00Z' }));
const recipe = { id: 'recipe', outputArticleId: 'sauce', outputArticleName: 'Salsa de la casa', outputQuantity: 20, outputUnitId: 'g', outputUnitSymbol: 'g',
  accessLevel: 'General', isActive: true, notes: 'Receta de prueba', ingredients: [{ articleId: 'lettuce', articleName: articles[0].name, quantity: 2, unitId: 'g', unitSymbol: 'g', baseQuantity: 2, baseUnitSymbol: 'g' }],
  preparationSteps: [{ id: 'step', stepNumber: 1, instructions: 'Mezclar los ingredientes', estimatedMinutes: 5, temperature: '180 C' }] };
const order = { id: 'order', number: 'PROD-001', producedAt: '2026-12-09T17:00:00Z', outputArticleName: 'Salsa de la casa', sourceWarehouseName: 'ECF Principal', destinationWarehouseName: 'ECF Principal', outputQuantity: 20, outputUnitSymbol: 'g', outputBaseUnitSymbol: 'g', totalCost: 4.75, unitCost: .2375, ingredients: [{ ...recipe.ingredients[0], unitCost: .2375, totalCost: 4.75 }] };
const catalog = { areas: [{ id: 'area', name: 'Cocina', isActive: true, userIds: ['user'], rules: [{ articleId: 'lettuce', warehouseId: 'main', frequency: 'Daily', weekDay: 1 }] }],
  users: [{ id: 'user', name: 'Jessica Chicaiza' }], articles: articles.map(a => ({ id: a.id, name: a.name, unitSymbol: 'g' })), warehouses };
const countBase = { id: 'count', areaId: 'area', areaName: 'Cocina', businessDate: '2026-12-09', counterName: 'Jessica Chicaiza', status: 'Submitted', submittedAt: '2026-12-09T17:00:00Z',
  lines: [-.0001, .004, 0, null].map((difference, i) => ({ id: `line-${i}`, articleId: 'lettuce', articleName: `${articles[0].name} ${i + 1}`, warehouseName: 'ECF Principal', unitSymbol: 'g', expectedQuantity: 1, quantity: difference == null ? null : 1 + difference, difference, countedAt: '2026-12-09T17:00:00Z', notes: 'Conteo de prueba' })) };
const finding = { code: 'BalanceMismatch', severity: 'Confirmed', articleId: 'lettuce', articleName: articles[0].name, warehouseId: 'main', warehouseName: 'ECF Principal',
  message: 'Saldo a verificar segun los movimientos', unitSymbol: 'g', expectedQuantity: .004, actualQuantity: -.0001, reference: 'MOV-001' };
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
let currentPage;
try {
 for (const width of [390, 1024, 1440]) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 600 });
  currentPage = page;
  const errors = [], writes = [], reads = []; let count = structuredClone(countBase);
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack); });
  await page.route('**/__inventory_workflow*', r => r.fulfill({ contentType: 'text/html', body: html }));
  await page.route('**/downloads/inventory-version.json', r => r.fulfill({ json: { versionName: 'checks', apkUrl: '/downloads/grimorio-inventario.apk' } }));
  await page.route('**/api/**', route => {
    const r = route.request(), url = new URL(r.url()), path = url.pathname;
    if (r.method() !== 'GET') {
      const data = r.postDataJSON(); writes.push({ path, method: r.method(), data });
      if (path.endsWith('/conteos/count/revisar')) { count = { ...count, status: data.decision, reviewNotes: data.notes }; return route.fulfill({ json: count }); }
      assert.ok(path.endsWith('/conteos/areas/area') || path.endsWith('/conversiones') || path.endsWith('/categorias/category')
        || path.endsWith('/bodegas/main') || path.endsWith('/produccion/ordenes'), 'Only expected intercepted writes');
      return route.fulfill({ json: path.endsWith('/produccion/ordenes') ? order : {} });
    }
    reads.push(url);
    if (path.endsWith('/conteos/configuracion')) return route.fulfill({ json: catalog });
    if (path.endsWith('/conteos/count')) return route.fulfill({ json: count });
    if (path.endsWith('/conteos')) return route.fulfill({ json: url.searchParams.get('status') === 'Submitted' && count.status !== 'Submitted' ? [] : [count] });
    if (path.endsWith('/conciliacion')) return route.fulfill({ json: { checkedAt: '2026-12-09T17:00:00Z', checkedBalances: 2, confirmedCount: 1, reviewCount: 0, incompleteCount: 0, totalFindings: 1, findings: [finding] } });
    if (path.endsWith('/movimientos')) return route.fulfill({ json: [{ id: 'movement', movedAt: '2026-12-09T17:00:00Z', baseQuantity: -.0001, baseUnitSymbol: 'g', reference: 'MOV-001' }] });
    if (path.endsWith('/produccion/opciones')) return route.fulfill({ json: { articles, warehouses, units, conversions: [] } });
    if (path.endsWith('/produccion/recetas')) return route.fulfill({ json: [recipe] });
    if (path.endsWith('/produccion/ordenes')) return route.fulfill({ json: [order] });
    if (path.endsWith('/articulos')) return route.fulfill({ json: articles });
    if (path.endsWith('/stock')) return route.fulfill({ json: stock });
    if (path.endsWith('/bodegas')) return route.fulfill({ json: warehouses });
    if (path.endsWith('/categorias')) return route.fulfill({ json: categories });
    if (path.endsWith('/unidades')) return route.fulfill({ json: units });
    if (path.endsWith('/conversiones')) return route.fulfill({ json: [{ id: 'conversion', originUnitName: 'Kilogramo', originUnitSymbol: 'kg', destinationUnitName: 'Gramo', destinationUnitSymbol: 'g', factor: 1000 }] });
    return route.fulfill({ json: [] });
  });
  const goto = async view => { await page.goto(`${base}/__inventory_workflow?view=${view}`); await page.locator('tr[data-row-key]').first().waitFor(); };
  const shot = async view => { assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${view}: page overflow at ${width}`); await page.screenshot({ path: resolve(output, `${view}-${width}.png`), fullPage: true }); };
  const save = async name => { const modal = page.locator('.ant-modal:visible'); await modal.locator('.ant-modal-footer button').filter({ hasText: new RegExp(`^${name}$`) }).click(); await modal.waitFor({ state: 'hidden' }); };
  for (const view of ['articles', 'stock']) {
    await goto(view);
    const search = page.getByLabel('Buscar articulos por nombre o codigo', { exact: true }); await search.fill('VER-001');
    assert.equal(await page.locator('tr[data-row-key]').count(), 1);
    assert.match(await page.locator('tr[data-row-key]').first().innerText(), /-0[.,]0001 g/);
    await search.fill(''); await page.getByRole('checkbox', { name: 'Solo stock fisico negativo', exact: true }).check();
    assert.equal(await page.locator('tr[data-row-key]').count(), 1, 'Reserved negative availability is not physical negative stock');
    await shot(view);
  }
  await goto('counts');
  await page.getByLabel('Buscar conteos', { exact: true }).fill('no-match'); assert.equal(await page.locator('tr[data-row-key]').count(), 0);
  await page.getByLabel('Buscar conteos', { exact: true }).fill('Jessica');
  await page.getByRole('button', { name: 'Revisar conteo Cocina 2026-12-09', exact: true }).click();
  const drawer = page.getByRole('dialog'); await drawer.getByText('Faltante', { exact: true }).waitFor();
  for (const label of ['Sobrante', 'Sin diferencia', 'Sin comparar']) await drawer.getByText(label, { exact: true }).waitFor();
  await drawer.getByRole('checkbox', { name: 'Solo lineas con diferencias', exact: true }).check();
  assert.equal(await drawer.locator('tr[data-row-key]').count(), 2);
  assert.ok(await drawer.getByRole('button', { name: 'Guardar revisión', exact: true }).isDisabled());
  await drawer.getByLabel('Motivo de revision', { exact: true }).fill('Revisado sin ajustar inventario');
  await drawer.screenshot({ path: resolve(output, `count-detail-${width}.png`) });
  await drawer.getByRole('button', { name: 'Guardar revisión', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.ant-drawer-footer button'));
  assert.deepEqual(writes.at(-1).data, { decision: 'Reviewed', notes: 'Revisado sin ajustar inventario' });
  assert.ok(!writes.some(w => w.path.includes('/movimientos')));
  await drawer.getByRole('button', { name: 'Close', exact: true }).click();
  await drawer.waitFor({ state: 'hidden' });
  const areasTab = page.locator('.ant-tabs-tab[data-node-key="config"] [role="tab"]');
  await areasTab.click();
  await page.locator('.ant-tabs-tab[data-node-key="config"] [aria-selected="true"]').waitFor();
  await page.getByRole('button', { name: 'Editar area Cocina', exact: true }).click();
  await page.getByRole('dialog').screenshot({ path: resolve(output, `count-area-${width}.png`) });
  await save('OK'); assert.deepEqual(writes.at(-1).data, catalog.areas[0]);

  await goto('reconciliation'); await page.locator('.ant-table-row-expand-icon').first().click();
  await page.getByText(finding.message, { exact: true }).first().waitFor();
  await shot('reconciliation');
  await page.getByRole('button', { name: `Movimientos de ${articles[0].name}`, exact: true }).click();
  await page.getByRole('dialog').getByText('MOV-001', { exact: true }).waitFor();
  assert.ok(reads.some(url => url.pathname.endsWith('/movimientos') && url.searchParams.get('articleId') === 'lettuce' && url.searchParams.get('warehouseId') === 'main'));

  await goto('units'); await page.getByLabel('Buscar unidades', { exact: true }).fill('kg');
  assert.equal(await page.locator('.inventory-table').first().locator('tr[data-row-key]').count(), 1);
  await page.getByLabel('Buscar unidades', { exact: true }).fill('');
  await page.getByLabel('Buscar conversiones', { exact: true }).fill('no-match'); assert.equal(await page.locator('.inventory-table').nth(1).locator('tr[data-row-key]').count(), 0);
  await page.getByLabel('Buscar conversiones', { exact: true }).fill(''); await shot('units');
  await page.getByRole('button', { name: /Nueva conversi/ }).click();
  const conversionDialog = page.getByRole('dialog');
  await conversionDialog.locator('#originUnitId').press('ArrowDown'); await page.getByText('Kilogramo (kg)', { exact: true }).last().click();
  await conversionDialog.locator('#destinationUnitId').press('ArrowDown'); await page.getByText('Gramo (g)', { exact: true }).last().click();
  await conversionDialog.locator('#factor').fill('1000');
  await save('Guardar'); assert.deepEqual(writes.at(-1).data, { originUnitId: 'kg', destinationUnitId: 'g', factor: 1000 });
  for (const [view, label, edit] of [['categories', 'Buscar categorias', 'Editar categoria Vegetales'], ['warehouses', 'Buscar bodegas', 'Editar bodega ECF Principal']]) {
    await goto(view); await page.getByLabel(label, { exact: true }).fill('no-match'); assert.equal(await page.locator('tr[data-row-key]').count(), 0);
    await page.getByLabel(label, { exact: true }).fill(''); await shot(view);
    await page.getByRole('button', { name: edit, exact: true }).click(); await save('Guardar');
    const value = writes.at(-1).data; assert.equal(value.name, view === 'categories' ? 'Vegetales' : 'ECF Principal');
    if (view === 'categories') assert.equal(value.color, '#28743b'); else { assert.equal(value.location, 'Planta baja'); assert.equal(value.isActive, true); }
  }
  await goto('production'); await shot('production');
  await page.getByRole('button', { name: 'Editar receta Salsa de la casa', exact: true }).click();
  await page.getByRole('dialog').screenshot({ path: resolve(output, `recipe-${width}.png`) });
  assert.ok(await page.getByRole('dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Recipe fits mobile');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Producir Salsa de la casa', exact: true }).click();
  const productionDialog = page.getByRole('dialog');
  for (const id of ['sourceWarehouseId', 'destinationWarehouseId']) {
    await productionDialog.locator(`#${id}`).press('ArrowDown'); await page.getByText('ECF Principal', { exact: true }).last().click();
  }
  await productionDialog.locator('#outputQuantity').fill('0.0001');
  await productionDialog.getByLabel('Resumen de produccion', { exact: true }).getByText(/0[.,]0001 g/).waitFor();
  assert.match(await productionDialog.getByLabel('Resumen de produccion', { exact: true }).innerText(), /0[.,]0001 g/);
  await productionDialog.screenshot({ path: resolve(output, `production-summary-${width}.png`) });
  await save('Producir'); assert.deepEqual(writes.at(-1).data, { productionRecipeId: 'recipe', sourceWarehouseId: 'main', destinationWarehouseId: 'main', outputQuantity: .0001, outputUnitId: 'g' });

  count = structuredClone(countBase); await page.goto(`${base}/__inventory_workflow?view=counts&readonly`);
  await page.getByRole('button', { name: 'Revisar conteo Cocina 2026-12-09', exact: true }).click();
  await page.getByRole('dialog').getByText('Faltante', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Guardar revisión', exact: true }).count(), 0, 'Read-only cannot review');
  assert.deepEqual(errors, []);
  console.log(`Inventory workflows ${width}px: filters, precision, count review/areas, reconciliation, conversion and production payloads passed; all API requests intercepted.`);
  await page.close();
 }
} catch (error) {
  if (currentPage && !currentPage.isClosed()) {
    await currentPage.screenshot({ path: resolve(output, 'failure.png'), fullPage: true });
    console.error((await currentPage.locator('body').innerText()).slice(0, 5000));
  }
  throw error;
} finally { await browser.close(); }
