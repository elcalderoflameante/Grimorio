import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.RESPONSIBILITIES_TEST_URL || 'http://127.0.0.1:5194';
const output = resolve('.tmp/responsibilities-browser');
mkdirSync(output, { recursive: true });

const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#fffaf0}#root{margin-left:250px;padding:24px;min-width:0}@media(max-width:767px){#root{margin-left:0;padding:12px}}</style>
</head><body><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
await import('/tests/fixtures/ResponsibilitiesHarness.tsx');</script></body></html>`;
const catalog = {
  areas: [{ id: 'a1', name: 'Salón', isActive: true }, { id: 'a2', name: 'Baños', isActive: true }],
  positions: [{ id: 'p1', name: 'Mesera 1 de apertura', isActive: true, workRoleId: 'r1', roleSlot: 1 }],
  workRoles: [{ id: 'r1', name: 'Mesera', areaName: 'Salón' }],
  employees: [{ id: 'e1', name: 'Ana María Chicaiza Vargas', hasUser: true }, { id: 'e2', name: 'Belén Ramírez', hasUser: true }],
  tasks: [{ id: 't1', name: 'Revisar jabón de manos', areaId: 'a2', positionId: 'p1', isActive: true, frequency: 'Daily',
    stage: 'Opening', instructions: 'Revisar el dispensador.', anchorDate: '2026-12-14', photoMode: 'After', daysOfWeekMask: 127,
    everyNDays: 1, windowMinutes: 20, checklist: [{ key: 'soap', label: 'Jabón de manos', options: ['Conforme', 'Reponer'], attentionOptions: ['Reponer'] }] }],
  assignments: [{ id: 'rotation', positionId: 'p1', employeeId: 'e1', fromDate: '2026-12-14', toDate: '2026-12-21', shiftStartTime: '08:00:00', isActive: true }],
};
const activities = [
  ['Revisar jabón de manos', 'Baños', 'Pending'],
  ['Preparar las mesas de la sección', 'Salón', 'Overdue'],
  ['Revisar estación de servicio', 'Salón', 'Completed'],
  ['Reponer servilletas', 'Salón', 'CompletedWithIssue'],
].map(([taskName, areaName, status], index) => ({
  id: `activity-${index}`, taskName, areaName, status, employeeId: 'e1', employeeName: catalog.employees[0].name,
  positionName: catalog.positions[0].name, stage: 'Opening', photoMode: 'After', workDate: '2026-12-14',
  availableAtUtc: '2026-12-14T13:00:00Z', dueAtUtc: '2026-12-14T13:20:00Z', checklist: [], answers: [], evidence: [],
}));
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
  for (const width of [320, 390, 1024, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 600, timezoneId: 'America/Guayaquil' });
    const errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    await page.clock.setFixedTime(new Date('2026-12-14T17:00:00Z'));
    await page.route('**/__responsibilities', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() !== 'GET') {
        writes.push({ path: url.pathname, body: request.postDataJSON() });
        if (url.pathname.endsWith('/pending-refresh')) return route.fulfill({ json: { retired: 1 } });
        return route.fulfill({ json: { saved: true } });
      }
      if (url.pathname.endsWith('/catalog')) return route.fulfill({ json: catalog });
      if (url.pathname.endsWith('/pending-refresh')) return route.fulfill({ json: [{
        retireId: 'old-copy', keepId: 'activity-0', taskName: 'Revisar jabón de manos',
        previousOwner: 'Belén Ramírez', currentOwner: 'Ana María Chicaiza Vargas', scheduledAtUtc: activities[0].availableAtUtc,
      }] });
      if (url.pathname.endsWith('/day')) return route.fulfill({ json: { workDate: url.searchParams.get('date'), activities,
        warnings: [{ positionName: 'Mesera 2', message: 'No hay un turno confirmado.' }] } });
      return route.fulfill({ json: {} });
    });
    const capture = async (name) => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: page overflow at ${width}`);
      await page.screenshot({ path: resolve(output, `${name}-${width}.png`), fullPage: true });
    };
    const openView = async (name) => {
      if (width < 768) {
        await page.locator('.responsibilities-view').click();
        await page.locator('.ant-select-dropdown:visible').getByText(name, { exact: true }).click();
      } else {
        await page.getByRole('tab', { name, exact: true }).click();
      }
    };
    await page.goto(`${base}/__responsibilities`);
    await page.getByRole('button', { name: 'Ver detalle de Revisar jabón de manos' }).waitFor().catch(async error => {
      console.error(await page.locator('body').innerText(), errors);
      throw error;
    });
    await capture('jornada');
    await page.getByRole('button', { name: /Vencidas 1/ }).click();
    assert.equal(await page.locator('tr[data-row-key]').count(), 1);
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await page.getByLabel('Buscar actividades', { exact: true }).fill('jabon');
    assert.equal(await page.locator('tr[data-row-key]').count(), 1);
    await page.getByRole('button', { name: 'Ver detalle de Revisar jabón de manos' }).click();
    const detail = page.getByRole('dialog', { name: 'Revisar jabón de manos' });
    await detail.getByRole('button', { name: 'Close', exact: true }).click();
    await detail.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Reemplazar responsable de Revisar jabón de manos' }).click();
    const replacement = page.getByRole('dialog', { name: 'Reemplazar responsable' });
    await replacement.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await replacement.waitFor({ state: 'hidden' });
    await openView('Puestos operativos');
    await page.getByText(/Casillero #1/).waitFor();
    await capture('puestos');
    await openView('Tareas y frecuencias');
    await page.getByLabel('Buscar tareas', { exact: true }).fill('inexistente');
    await page.getByText('No hay resultados para estos filtros').waitFor();
    await page.getByLabel('Buscar tareas', { exact: true }).fill('baños');
    await page.getByRole('button', { name: 'Editar Revisar jabón de manos' }).click();
    const editor = page.getByRole('dialog', { name: 'Editar tarea' });
    await editor.getByLabel('Nombre del control').waitFor();
    assert.equal(await editor.getByLabel('Nombre del control').inputValue(), 'Jabón de manos');
    const saveTask = editor.getByRole('button', { name: 'Guardar', exact: true });
    await saveTask.waitFor().catch(async error => {
      console.error(await editor.innerText(), errors);
      throw error;
    });
    await editor.scrollIntoViewIfNeeded();
    const bounds = await editor.evaluate(element => {
      const box = element.getBoundingClientRect();
      const body = element.querySelector('.ant-modal-body');
      return { left: box.left, right: box.right, scroll: body.scrollWidth, client: body.clientWidth };
    });
    await editor.screenshot({ path: resolve(output, `dialog-${width}.png`) });
    assert.ok(bounds.left >= -1 && bounds.right <= width + 1 && bounds.scroll <= bounds.client + 1, JSON.stringify(bounds));
    await capture('editar-tarea');
    await saveTask.click();
    await editor.waitFor({ state: 'hidden' });
    assert.equal(writes.length, 1);
    assert.ok(writes[0].path.endsWith('/tasks/t1'));
    assert.equal(writes[0].body.areaId, 'a2');
    assert.equal(writes[0].body.positionId, 'p1');
    assert.deepEqual(writes[0].body.checklist[0].attentionOptions, ['Reponer']);
    await openView('Jornadas y evidencias');
    await page.getByRole('button', { name: 'Actualizar tareas pendientes' }).click();
    const preview = page.getByRole('dialog', { name: 'Revisar tareas pendientes' });
    await preview.getByText(/Retirar: Belén Ramírez/).waitFor();
    await preview.getByText(/Conservar: Ana María Chicaiza Vargas/).waitFor();
    assert.equal(writes.length, 1);
    await preview.getByRole('button', { name: 'Retirar pendientes' }).click();
    await preview.waitFor({ state: 'hidden' });
    assert.deepEqual(writes[1]?.body, { date: '2026-12-14', changes: [{ retireId: 'old-copy', keepId: 'activity-0' }] });
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('Responsabilidades: jornada, filtros, detalle, puestos y guardado verificados en 4 anchos.');
} finally {
  await browser.close();
}
