import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.MENU_CATALOG_TEST_URL || 'http://127.0.0.1:5185';
const output = resolve('.tmp/menu-catalog'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
await import('/@vite/client');await import('/tests/fixtures/MenuCatalogHarness.tsx');</script></body></html>`;
const names = ['Limonada de combo', 'Hamburguesa de combo', 'Porcion 4 alitas', 'Papas de combo'];
const stations = [{ id: 'bar', name: 'Bar' }, { id: 'grill', name: 'Parrilla' }, { id: 'fryer', name: 'Fritos' }];
const children = names.map((name, index) => ({ id: `child-${index}`, name, generalName: name, menuCategoryId: 'category', categoryName: 'Combos',
  stationId: stations[Math.min(index, 2)].id, stationName: stations[Math.min(index, 2)].name,
  isActive: true, availableForSale: true, isCombo: false, saleVisibility: 'ComponentsOnly', price: 0,
  totalIngredients: 0, displayOrder: index, internalCode: `M-CHILD${index}`, modifierGroups: index === 2 ? [{
    id: 'sauce', name: 'Sabor', isActive: true, isRequired: true, minSelections: 1, maxSelections: 1,
    options: [{ id: 'pineapple', name: 'Pina', isActive: true, priceDelta: 0 }],
  }] : [] }));
const combo = { ...children[0], id: 'combo', name: 'Combo nuevo', generalName: 'Combo nuevo', internalCode: 'M-COMBO',
  saleVisibility: 'PromotionsOnly', price: 9, isCombo: true, stationId: null, stationName: null, modifierGroups: [], taxRateId: 'iva',
  comboComponents: children.map((child, index) => ({ componentItemId: child.id, name: child.name, generalName: child.generalName,
    stationId: child.stationId, stationName: child.stationName, quantity: 1, modifierSelections: [], selectableModifierGroupIds: index === 2 ? ['sauce'] : [] })) };
const legacy = { ...children[0], id: 'legacy', name: 'Combo anterior', generalName: 'Combo anterior', internalCode: 'M-OLD',
  saleVisibility: 'PromotionsOnly', price: 9, isActive: false, availableForSale: false };
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } });
    const page = await context.newPage(); const errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    let scenario = 'reject';
    await page.route('**/__menu_catalog*', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      if (request.method() !== 'GET') {
        assert.equal(request.method(), 'PUT'); assert.ok(path.endsWith('/menu/items/combo'));
        writes.push(request.postDataJSON());
        return route.fulfill(scenario === 'reject' ? { status: 400, json: { message: 'Este item ya tiene pedidos. Crea un combo nuevo.' } }
          : { json: { ...combo, ...writes.at(-1) } });
      }
      if (path.endsWith('/menu/items')) return route.fulfill({ json: [combo, legacy, ...children] });
      if (path.endsWith('/menu/categorias')) return route.fulfill({ json: [{ id: 'category', name: 'Combos' }] });
      if (path.endsWith('/pos/estaciones')) return route.fulfill({ json: stations });
      if (path.endsWith('/tarifas')) return route.fulfill({ json: [{ id: 'iva', name: 'IVA 15%', percentage: 15, sriCode: '4' }] });
      return route.fulfill({ json: [] });
    });
    const row = name => page.locator('tbody tr').filter({ has: page.locator('strong', { hasText: name }) });
    await page.goto(`${base}/__menu_catalog`);
    await row('Combo nuevo').waitFor();
    const toggle = page.getByRole('switch', { name: 'Mostrar inactivos', exact: true });
    assert.equal(await toggle.isChecked(), false); assert.equal(await row('Combo anterior').count(), 0);
    await toggle.click(); await row('Combo anterior').waitFor();
    assert.equal(await row('Combo anterior').getByText('Inactivo', { exact: true }).count(), 1);
    const search = page.getByPlaceholder(/Buscar por nombre/);
    await search.fill('combo anterior'); await row('Combo anterior').waitFor();
    await toggle.click(); assert.equal(await row('Combo anterior').count(), 0, 'Inactive search results stay hidden until requested');
    await toggle.click(); await page.getByRole('button', { name: 'Limpiar filtros', exact: true }).click();
    await row('Combo anterior').waitFor(); assert.ok(await toggle.isChecked(), 'Clear search keeps explicit inactive visibility');
    await page.mouse.move(width - 5, 5); await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(output, `inactive-visible-${width}.png`) });
    await toggle.click();
    await page.getByRole('button', { name: 'Acciones de Combo nuevo', exact: true }).click();
    await page.getByRole('menuitem', { name: /Editar/ }).click();
    const modal = page.getByRole('dialog');
    await modal.getByRole('checkbox', { name: 'Cliente elige: Sabor', exact: true }).waitFor();
    assert.ok(await modal.getByRole('checkbox', { name: 'Cliente elige: Sabor', exact: true }).isChecked());
    assert.equal(await modal.getByRole('combobox', { name: /Plato del componente/ }).count(), 4);
    const save = () => modal.locator('.ant-modal-footer .ant-btn-primary');
    await save().click();
    await page.getByText('Este item ya tiene pedidos. Crea un combo nuevo.', { exact: true }).waitFor();
    assert.equal(writes.length, 1);
    assert.equal(writes[0].comboComponents.length, 4, 'All existing components survive modal opening and validation');
    assert.deepEqual(writes[0].comboComponents[2].selectableModifierGroupIds, ['sauce']);
    assert.equal(writes[0].stationId, null, 'Combo does not need its own station');
    assert.equal(await modal.isVisible(), true, 'Rejected update leaves form intact');
    scenario = 'success'; await save().click(); await modal.waitFor({ state: 'hidden' });
    assert.equal(writes[1].comboComponents.length, 4);
    assert.deepEqual(writes[1].comboComponents, writes[0].comboComponents);
    await toggle.click(); await row('Combo anterior').waitFor();
    await page.goto(`${base}/__menu_catalog`); await row('Combo nuevo').waitFor();
    assert.equal(await row('Combo anterior').count(), 0, 'Opening the screen starts with active items again');
    await page.goto(`${base}/__menu_catalog?readonly=1`); await row('Combo nuevo').waitFor();
    assert.equal(await page.getByRole('button', { name: /Nuevo/ }).count(), 0);
    await page.getByRole('switch', { name: 'Mostrar inactivos', exact: true }).click();
    await row('Combo anterior').waitFor();
    assert.deepEqual(errors, []);
    await context.close(); console.log(`Menu catalog ${width}px passed: active default, inactive toggle, search, permissions, four components and actionable save errors.`);
  }
} finally { await browser.close(); }
