import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.PERSONAL_TEST_URL || 'http://127.0.0.1:5183';
const output = resolve('.tmp/personal'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#f3eadc}#root{margin-left:250px;padding:24px;min-width:0}@media(max-width:767px){#root{margin-left:0;padding:12px}}</style>
</head><body><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
await import('/@vite/client');await import('/tests/fixtures/PersonalHarness.tsx');</script></body></html>`;
const employees = Array.from({ length: 15 }, (_, i) => ({ id: `person-${i}`, firstName: `Colab${String(i).padStart(2, '0')}`, lastName: 'Elizabeth Chicaiza Vargas',
  email: `colab${i}@checks.invalid`, identificationNumber: `171234${String(i).padStart(4, '0')}`, positionId: 'position', positionName: 'Mesero',
  isActive: i < 12, userEmail: `cuenta${i}@checks.invalid`, userIsActive: true, baseSalary: 500, hireDate: '2026-01-01T12:00:00Z' }));
const shifts = [{ id: 'shift', branchId: 'fixture', employeeId: 'person-0', employeeName: 'Colab00 Elizabeth Chicaiza Vargas',
  date: '2026-12-09', startTime: '13:00:00', endTime: '21:00:00', breakDuration: '00:30:00', lunchDuration: '00:00:00',
  workAreaId: 'area', workAreaName: 'Salon principal', workAreaColor: '#28743b', workRoleId: 'role', workRoleName: 'Atencion de mesas', notes: 'Turno de prueba' }];
const summary = [{ employeeId: 'person-0', employeeName: shifts[0].employeeName, positionName: 'Mesero', bankAccount: '', baseSalary: 500,
  iessEmployee: 47.25, iessEmployer: 55, incomeTax: 0, decimoThird: 0, decimoFourth: 0, reserveFund: 0,
  overtime50: 0, overtime100: 0, otherIncome: 10, otherDeductions: 0, advances: 20, consumptions: 5,
  totalIncome: 510, totalDeductions: 72.25, netPay: 437.75 }];
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
 for (const width of [390, 1024, 1440]) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 600, timezoneId: 'America/Guayaquil' });
  await page.clock.setFixedTime(new Date('2026-12-09T17:00:00Z'));
  const errors = [], requests = [], writes = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/__personal*', r => r.fulfill({ contentType: 'text/html', body: html }));
  await page.route('**/api/**', route => {
    const r = route.request(), url = new URL(r.url()), path = url.pathname; requests.push(url);
    if (r.method() !== 'GET') { writes.push(path); return route.abort(); }
    if (path.endsWith('/employees/paged')) {
      let result = employees.filter(e => url.searchParams.get('onlyActive') !== 'true' || e.isActive);
      const term = (url.searchParams.get('search') || '').trim().toLowerCase();
      result = result.filter(e => `${e.firstName} ${e.lastName} ${e.email} ${e.identificationNumber}`.toLowerCase().includes(term));
      const pageSize = Number(url.searchParams.get('pageSize')), pageNumber = Math.min(Number(url.searchParams.get('pageNumber')), Math.max(1, Math.ceil(result.length / pageSize)));
      return route.fulfill({ json: { items: result.slice((pageNumber - 1) * pageSize, pageNumber * pageSize), totalCount: result.length, pageNumber, pageSize } });
    }
    if (path.endsWith('/positions')) return route.fulfill({ json: { items: [{ id: 'position', name: 'Mesero', description: 'Atencion de mesas y clientes del restaurante', isActive: true }] } });
    if (path.endsWith('/employees') || path.endsWith('/employees/eligible')) return route.fulfill({ json: [employees[0]] });
    if (path.endsWith('/access-options')) return route.fulfill({ json: { roles: [], users: [] } });
    if (/\/employees\/person-\d+$/.test(path)) return route.fulfill({ json: employees[0] });
    if (path.endsWith('/payroll/summary')) return route.fulfill({ json: summary });
    if (path.endsWith('/payroll/configuration')) return route.fulfill({ json: null });
    if (path.endsWith('/roles/employee/person-0')) return route.fulfill({ json: [{ id: 'payroll', employeeId: 'person-0', year: 2026, month: 12, status: 2 }] });
    if (path.endsWith('/branches/current')) return route.fulfill({ json: { id: 'fixture', name: 'El Caldero Flameante', timeZoneId: 'America/Guayaquil' } });
    if (path.endsWith('/scheduling/shifts')) return route.fulfill({ json: shifts });
    if (path.endsWith('/scheduling/configuration')) return route.fulfill({ json: { freeDayColor: '#e8e8e8' } });
    if (path.endsWith('/kiosks')) return route.fulfill({ json: [{ id: 'kiosk', name: 'Entrada del restaurante', status: 'Active', deviceIdentifier: 'device-checks-long-identifier', lastSeenAtUtc: '2026-12-09T17:00:37Z', appVersion: '1.0.0' }] });
    return route.fulfill({ json: [] });
  });
  const screenshot = async view => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${view}: page overflow at ${width}`);
    await page.screenshot({ path: resolve(output, `${view}-${width}.png`), fullPage: true });
  };
  await page.goto(`${base}/__personal?view=employees`);
  await page.getByText(employees[0].email, { exact: true }).waitFor();
  await page.locator('.ant-pagination-item-2').click();
  await page.getByText(employees[11].email, { exact: true }).waitFor();
  assert.equal(await page.locator('tr[data-row-key]').count(), 2);
  const search = page.getByLabel('Buscar empleados', { exact: true });
  await search.fill('Colab11'); await page.waitForResponse(r => r.url().includes('search=Colab11'));
  await page.getByText(employees[11].email, { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('tr[data-row-key]').length === 1);
  await search.fill(''); await page.waitForResponse(r => /search=$/.test(r.url()) && r.url().includes('/employees/paged'));
  await page.getByText(employees[0].email, { exact: true }).waitFor();
  if (width < 992) { await page.locator('.ant-table-row-expand-icon').first().click(); await page.getByText('Usuario vinculado', { exact: true }).waitFor(); }
  await screenshot('employees');
  await page.getByRole('button', { name: `Ver empleado ${employees[0].firstName} ${employees[0].lastName}`, exact: true }).click();
  assert.equal(await page.locator('body').getAttribute('data-selected-employee'), 'person-0');
  await page.getByRole('switch', { name: 'Mostrar inactivos', exact: true }).click();
  await page.waitForResponse(r => r.url().includes('onlyActive=false'));
  assert.ok(requests.some(url => url.pathname.endsWith('/employees/paged') && url.searchParams.get('pageNumber') === '2'));

  await page.goto(`${base}/__personal?view=detail`);
  await page.waitForFunction(() => document.querySelector('#firstName')?.value === 'Colab00');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const header = page.locator('.employee-detail-header');
  assert.ok((await header.innerText()).includes(employees[0].lastName));
  const headerBox = await header.boundingBox(); assert.ok(headerBox.y >= 0 && headerBox.y + headerBox.height <= 900, 'Employee header stays visible');
  await page.screenshot({ path: resolve(output, `detail-${width}.png`), fullPage: true });

  await page.goto(`${base}/__personal?view=positions`);
  await page.getByText('Mesero', { exact: true }).waitFor();
  await page.getByLabel('Buscar posiciones', { exact: true }).fill('no-match'); assert.equal(await page.locator('tr[data-row-key]').count(), 0);
  await page.getByLabel('Buscar posiciones', { exact: true }).fill('');
  await screenshot('positions');
  await page.getByRole('button', { name: 'Editar posicion Mesero', exact: true }).click();
  await page.getByRole('dialog').waitFor(); await page.keyboard.press('Escape');

  await page.goto(`${base}/__personal?view=schedule`);
  await page.getByRole('tab', { name: 'Agenda', exact: true }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('[role=tab]')].some(tab => tab.textContent === 'Agenda' && tab.getAttribute('aria-selected') === 'true'));
  await page.getByRole('button', { name: /13:00 - 21:00.*Colab00/ }).waitFor();
  await screenshot('schedule');
  await page.getByRole('button', { name: /13:00 - 21:00.*Colab00/ }).click();
  await page.getByRole('dialog', { name: 'Editar turno', exact: true }).waitFor(); await page.keyboard.press('Escape');

  await page.goto(`${base}/__personal?view=payroll`);
  await page.getByRole('button', { name: /Colab00.*Sueldo/ }).click();
  const context = page.getByLabel('Empleado y periodo de nomina', { exact: true });
  await context.getByText('Autorizado', { exact: true }).waitFor();
  assert.ok((await context.innerText()).includes('$437.75'));
  for (const name of ['Generar rol del per\u00edodo', 'Registrar adelanto', 'Registrar consumo', 'Registrar ajuste']) {
    assert.equal(await page.getByRole('button', { name, exact: true }).isDisabled(), true, 'Authorized role remains locked');
  }
  await page.getByLabel('Buscar empleado en nomina', { exact: true }).fill('no-match');
  assert.equal(await page.locator('.payroll-person').count(), 0); assert.ok((await context.innerText()).includes('$437.75'));
  await page.getByLabel('Buscar empleado en nomina', { exact: true }).fill('');
  await screenshot('payroll');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const contextBox = await context.boundingBox(); assert.ok(contextBox.y >= 0 && contextBox.y < 900, 'Employee context remains visible');

  await page.goto(`${base}/__personal?view=kiosks`);
  await page.getByText('Entrada del restaurante', { exact: true }).waitFor();
  if (width < 992) await page.locator('.ant-table-row-expand-icon').first().click();
  await screenshot('kiosks');
  assert.deepEqual(errors, []); assert.deepEqual(writes, [], 'No employee, schedule, biometric or payroll writes');
  console.log(`Personal ${width}px: paged search, responsive lists, agenda, locked payroll totals and devices passed; intercepted reads only.`);
  await page.close();
 }
} finally { await browser.close(); }
