import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.ADMIN_TEST_URL || 'http://127.0.0.1:5182';
const output = resolve('.tmp/administration'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#f3eadc}#root{margin-left:250px;padding:24px;min-width:0}@media(max-width:767px){#root{margin-left:0;padding:12px}}</style>
</head><body><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
await import('/@vite/client');await import('/tests/fixtures/AdministrationHarness.tsx');</script></body></html>`;
const permissions = [
  { id: '11111111-1111-4111-8111-111111111111', code: 'POS.Orders.View', description: 'Consultar pedidos y mesas de la sucursal', isActive: true },
  { id: '22222222-2222-4222-8222-222222222222', code: 'Admin.Users.Update', description: 'Modificar los datos de acceso de usuarios del restaurante', isActive: true },
];
const roles = [{ id: 'role', name: 'Responsable de caja y atencion', description: 'Responsable de cobros, pedidos y atencion de mesas de la sucursal principal', isActive: true, permissions: permissions.map(p => p.code) }];
const users = [{ id: 'user', firstName: 'Jessica Elizabeth', lastName: 'Chicaiza Vargas', email: 'jessica.chicaiza@elcalderoflameante.com',
  employeeName: 'Jessica Elizabeth Chicaiza Vargas', employeeId: 'employee', isActive: true, hasKdsPin: true,
  roles: ['Mesero', 'Cajero', 'Cocina'], roleDetails: [{ roleId: 'role', roleName: roles[0].name }] },
{ id: 'inactive', firstName: 'Pamela', lastName: 'Checks', email: 'inactive@checks.invalid', isActive: false, roles: [] }];
const branch = { id: 'branch', name: 'El Caldero Flameante - Sucursal Principal', code: 'ECF-MAIN', identificationNumber: '1721141792001', phone: '0964135806',
  email: 'admin@elcalderoflameante.com', timeZoneId: 'America/Guayaquil', publicMenuEnabled: true, publicOrderingEnabled: false,
  isActive: true, address: 'Alfredo Escudero, Quito', latitude: -0.2298, longitude: -78.5249 };
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
 for (const width of [390, 1024, 1440]) {
  const height = width < 992 ? 700 : 900;
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 992 });
  const errors = [], writes = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://**', r => r.abort());
  await page.route('**/__administration*', r => r.fulfill({ contentType: 'text/html', body: html }));
  await page.route('**/api/**', route => {
    const r = route.request(), path = new URL(r.url()).pathname;
    if (r.method() !== 'GET') {
      writes.push({ path, method: r.method(), data: r.postDataJSON() });
      assert.ok((r.method() === 'PUT' && ['/users/user', '/roles/role', '/permissions/' + permissions[0].id, '/branches/current'].some(p => path.endsWith(p)))
        || (r.method() === 'POST' && ['/roles/role/permissions', '/users/user/roles'].some(p => path.endsWith(p))), 'Only expected intercepted writes');
      return route.fulfill({ json: path.includes('/branches/') ? { ...branch, ...r.postDataJSON() } : {} });
    }
    if (path.endsWith('/users')) return route.fulfill({ json: users });
    if (path.endsWith('/roles')) return route.fulfill({ json: roles });
    if (path.endsWith('/permissions')) return route.fulfill({ json: permissions });
    if (path.endsWith('/branches/current')) return route.fulfill({ json: branch });
    if (path.endsWith('/employee-options')) return route.fulfill({ json: [{ id: 'employee', firstName: users[0].firstName, lastName: users[0].lastName, isActive: true, linkedUserId: 'user' }] });
    return route.fulfill({ json: [] });
  });
  const checkLayout = async view => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${view}: page overflow at ${width}`);
    if (width === 1440 || width < 992) {
      assert.ok(await page.locator('.admin-table .ant-table-content').evaluate(el => el.scrollWidth <= el.clientWidth + 1), `${view}: no desktop table scroll`);
    }
    if (width < 992) {
      assert.ok(await page.locator('.admin-actions .ant-btn-icon-only').first().evaluate(el => {
        const box = el.getBoundingClientRect(); return box.width >= 44 && box.height >= 44;
      }), 'Touch targets at least 44px');
      await page.locator('.ant-table-row-expand-icon').first().click();
      await page.getByText(view === 'users' ? 'PIN de acceso' : 'Descripcion', { exact: true }).waitFor();
    }
    await page.screenshot({ path: resolve(output, `${view}-${width}.png`), fullPage: true });
  };
  const saveDialog = async () => {
    const dialog = page.getByRole('dialog'); await dialog.waitFor();
    const box = await dialog.locator('.ant-modal-container').boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= height, 'Modal fits viewport');
    await dialog.getByRole('button', { name: /^(OK|Guardar)$/ }).click();
    await dialog.waitFor({ state: 'hidden' });
  };
  for (const view of ['users', 'roles', 'permissions']) {
    await page.goto(`${base}/__administration?view=${view}`);
    await page.locator('tr[data-row-key]').first().waitFor();
    await checkLayout(view);
    const search = page.getByRole('searchbox').or(page.getByRole('textbox', { name: view === 'users' ? 'Buscar usuarios' : view === 'roles' ? 'Buscar roles' : 'Buscar permisos', exact: true }));
    await search.fill('no-match-for-checks'); assert.equal(await page.locator('tr[data-row-key]').count(), 0);
    await search.fill(view === 'users' ? 'Cajero' : view === 'roles' ? 'cobros' : 'POS.Orders.View');
    assert.equal(await page.locator('tr[data-row-key]').count(), 1);
    await search.fill('');
    if (view === 'users') {
      assert.equal(await page.getByText('inactive@checks.invalid', { exact: true }).count(), 0);
      await page.getByRole('switch', { name: 'Mostrar inactivos', exact: true }).click();
      await page.getByText('inactive@checks.invalid', { exact: true }).waitFor();
      const row = page.getByRole('row').filter({ hasText: users[0].email });
      await row.getByRole('button', { name: 'Editar usuario', exact: true }).click();
      await saveDialog();
      assert.deepEqual(writes.at(-1).data, { employeeId: 'employee', firstName: users[0].firstName, lastName: users[0].lastName, isActive: true });
      await row.getByRole('button', { name: 'Asignar roles', exact: true }).click();
      await saveDialog(); assert.deepEqual(writes.at(-1).data, { roleIds: ['role'] });
    } else if (view === 'roles') {
      await page.getByRole('button', { name: `Editar rol ${roles[0].name}`, exact: true }).click();
      await saveDialog(); assert.deepEqual(writes.at(-1).data, { name: roles[0].name, description: roles[0].description, isActive: true });
      await page.getByRole('button', { name: `Permisos de ${roles[0].name}`, exact: true }).click();
      const dialog = page.getByRole('dialog'); await dialog.waitFor();
      await dialog.screenshot({ path: resolve(output, `permission-picker-${width}.png`) });
      await dialog.getByRole('button', { name: 'Guardar permisos', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' }); assert.deepEqual(writes.at(-1).data, { permissionIds: permissions.map(p => p.id) });
    } else {
      await page.getByRole('button', { name: `Editar permiso ${permissions[0].code}`, exact: true }).click();
      await saveDialog(); assert.deepEqual(writes.at(-1).data, { description: permissions[0].description, isActive: true });
    }
    await page.goto(`${base}/__administration?view=${view}&readonly`);
    await page.locator('tr[data-row-key]').first().waitFor();
    assert.equal(await page.locator('.admin-actions button').count(), view === 'users' ? 1 : 0, 'Existing administrator reset-password rule remains independent');
  }
  await page.goto(`${base}/__administration?view=branch`);
  await page.locator('#name').waitFor(); await page.waitForFunction(() => document.querySelector('#name')?.value.includes('Caldero'));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Branch fits viewport');
  await page.screenshot({ path: resolve(output, `branch-${width}.png`), fullPage: true });
  await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  await page.getByText('Sucursal actualizada correctamente.', { exact: true }).waitFor();
  const saved = writes.at(-1).data;
  for (const key of Object.keys(branch).filter(key => key !== 'id')) assert.deepEqual(saved[key], branch[key], `Branch keeps ${key}`);
  assert.deepEqual(errors, []);
  console.log(`Administration ${width}px: layout, search, modals, existing access checks and unchanged save payloads passed; only intercepted writes.`);
  await page.close();
 }
} finally { await browser.close(); }
