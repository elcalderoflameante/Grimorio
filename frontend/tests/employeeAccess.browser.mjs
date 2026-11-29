import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || '.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.EMPLOYEE_TEST_URL || 'http://127.0.0.1:5175';
const output = resolve('.tmp/employee-access'); mkdirSync(output, { recursive: true });
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:12px;background:#fffaf0"><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
await import('/@vite/client');await import('/tests/fixtures/EmployeeAccessHarness.tsx');</script></body></html>`;
const prefix = '171234567';
const sum = [...prefix].reduce((s, char, i) => { const n = Number(char) * (i % 2 ? 1 : 2); return s + (n > 9 ? n - 9 : n); }, 0);
const employee = { id:'staff', firstName:'Maria', lastName:'Checks', email:'staff@checks.invalid', phone:'0999999999',
  identificationNumber:prefix + ((10 - sum % 10) % 10), positionId:'waiter', positionName:'Mesera', hireDate:'2026-01-01T12:00:00Z',
  isActive:true, contractType:0, weeklyMinHours:40, weeklyMaxHours:40, baseSalary:500, bankAccount:'', freeDaysPerMonth:6,
  decimoThirdMonthly:true, decimoFourthMonthly:true, reserveFundMonthly:false };
const browser = await chromium.launch({channel:'msedge',headless:true});
try {
 for (const width of [390,1440]) {
  const page = await browser.newPage({viewport:{width,height:1000}});
  const errors=[], writes=[], logs=[]; let linked=false;
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>logs.push(msg.text()));
  await page.route('**/__employee_access*',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.route('**/api/**',route=>{
   const request=route.request(),path=new URL(request.url()).pathname;
   if(request.method()==='PUT'&&path.endsWith('/employees/staff')) { writes.push(request.postDataJSON());return route.fulfill({json:employee}); }
   assert.equal(request.method(),'GET','No live writes allowed');
   if(path.endsWith('/employees/access-options')) return route.fulfill({json:{roles:[{roleId:'role',roleName:'Mesero'}],users:[{id:'existing',firstName:'Ana',lastName:'Checks',email:'existing@checks.invalid',isActive:true,roles:['Mesero']}]}});
   if(path.endsWith('/employees/staff'))return route.fulfill({json:{...employee,...(linked?{userId:'account',userEmail:'account@checks.invalid',userIsActive:false,userRoles:['Mesero']}: {})}});
   if(path.endsWith('/positions'))return route.fulfill({json:{items:[{id:'waiter',name:'Mesera'}]}});
   return route.fulfill({json:[]});
  });
  await page.goto(`${base}/__employee_access`);
  await page.locator('#firstName').waitFor();
  await page.waitForFunction(()=>document.querySelector('#firstName')?.value==='Maria');
  const action=page.getByRole('combobox',{name:'Accion de acceso',exact:true});
  await action.press('ArrowDown'); await page.getByText('Crear usuario',{exact:true}).click();
  await page.locator('#accessPassword').fill('Temporary-checks-123');
  await page.locator('#accessRoles').click();await page.getByText('Mesero',{exact:true}).last().click();
  await page.keyboard.press('Escape');
  await page.getByRole('heading',{name:'Acceso al ERP',exact:true}).click();
  await page.getByRole('region',{name:'Acceso al ERP'}).screenshot({path:resolve(output,`access-${width}.png`)});
  await page.getByRole('button',{name:'Guardar',exact:true}).click();
  await page.waitForFunction(()=>document.body.dataset.saved==='yes');
  assert.equal(writes.at(-1).access.action,'Create');
  assert.equal(writes.at(-1).access.email,employee.email);
  assert.deepEqual(writes.at(-1).access.roleIds,['role']);
  assert.ok(!logs.some(log=>log.includes('Temporary-checks-123')),'Never log credentials');
  linked=true;
  await page.goto(`${base}/__employee_access`);
  await page.getByText('account@checks.invalid',{exact:true}).waitFor();
  await action.press('ArrowDown');await page.getByText('Reactivar usuario',{exact:true}).click();
  await page.getByRole('button',{name:'Guardar',exact:true}).click();
  await page.waitForFunction(()=>document.body.dataset.saved==='yes');
  assert.equal(writes.at(-1).access.action,'Reactivate');
  await page.goto(`${base}/__employee_access?manage=0`);
  await page.getByText('account@checks.invalid',{exact:true}).waitFor();
  assert.equal(await action.count(),0,'HR-only cannot manage access');
  await page.getByRole('switch').first().click();
  await page.getByText('El usuario vinculado se inactivara y sus sesiones quedaran revocadas al guardar.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Guardar',exact:true}).click();
  await page.waitForFunction(()=>document.body.dataset.saved==='yes');
  assert.equal(writes.at(-1).isActive,false);assert.equal(writes.at(-1).access,undefined);
  assert.deepEqual(errors,[]);
  console.log(`Employee access ${width}px: account creation, reactivation, HR permissions and deactivation payloads passed; only intercepted writes.`);
  await page.close();
 }
}finally{await browser.close();}
