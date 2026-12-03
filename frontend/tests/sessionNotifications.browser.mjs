import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(resolve('.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const base = process.env.SESSION_ALERTS_TEST_URL || 'http://127.0.0.1:5177';
const output = resolve('.tmp/session-notifications');
mkdirSync(output, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:16px"><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
window.__vite_plugin_react_preamble_installed__ = true;
await import('/@vite/client'); await import('/tests/fixtures/SessionNotificationsHarness.tsx');
</script></body></html>`;
const hubModule = `
export class HubConnection {}
export class HubConnectionBuilder {
  withUrl(url) { this.url = url; return this; }
  withAutomaticReconnect() { return this; }
  build() {
    const handlers = new Map();
    const hub = { url: this.url, started: false, cancelled: false, handlers,
      on(event, fn) { handlers.set(event, fn); }, off(event) { handlers.delete(event); },
      onclose(fn) { this.closed = fn; }, onreconnected() {}, onreconnecting() {},
      async start() { await Promise.resolve(); if (!this.cancelled) this.started = true; },
      async stop() { this.cancelled = true; this.started = false; this.closed?.(); },
      async invoke(method) {
        if (method === 'Join') { window.__joins++; return { url: 'wss://fixture.invalid', token: 'fake', identity: 'me',
          state: { revision: 0, participants: [{ identity: 'me', name: 'Cajero' }], speaker: null, leaseId: null } }; }
        if (method === 'Acquire') return 'lease';
        if (method === 'Renew') return true;
      },
    };
    window.__hubs.push(hub); return hub;
  }
}`;
const roomModule = `
export const RoomEvent = { TrackSubscribed: 'track', TrackUnsubscribed: 'untrack', Disconnected: 'disconnected', Reconnecting: 'reconnecting' };
export const Track = { Kind: { Audio: 'audio' } };
export class Room {
  constructor() { this.handlers = {}; this.canPlaybackAudio = window.__audioAllowed; this.connected = false;
    this.localParticipant = { permissions: { canPublish: true }, setMicrophoneEnabled: async enabled => { window.__microphones.push(enabled); } };
    window.__rooms.push(this);
  }
  on(event, fn) { this.handlers[event] = fn; return this; }
  async connect() { this.connected = true; }
  async disconnect() { this.connected = false; this.handlers.disconnected?.(); }
  async startAudio() { this.canPlaybackAudio = window.__audioAllowed; if (!this.canPlaybackAudio) throw new Error('Autoplay blocked'); }
}`;
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
try {
  for (const [width, permission, audioAllowed] of [[390, 'granted', true], [1440, 'default', false], [390, 'denied', true]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(60000);
    const errors = []; let rows = [], loads = 0;
    page.on('pageerror', error => { errors.push(error.message); console.error(error.stack); });
    page.on('console', event => { if (event.type() === 'error') console.error(event.text()); });
    await page.addInitScript(({ permission, audioAllowed }) => {
      window.__hubs = []; window.__rooms = []; window.__joins = 0; window.__microphones = [];
      window.__tones = 0; window.__notices = []; window.__spoken = []; window.__permissionPrompts = 0;
      window.__permission = permission; window.__audioAllowed = audioAllowed;
      window.addEventListener('pointerdown', event => {
        if (event.target instanceof Element && event.target.closest('[data-unlock-audio]')) window.__audioAllowed = true;
      }, true);
      window.AudioContext = class {
        state = 'suspended'; currentTime = 0; destination = {};
        async resume() { this.state = window.__audioAllowed ? 'running' : 'suspended'; }
        async close() { this.state = 'closed'; }
        createOscillator() { return { frequency: {}, connect() {}, disconnect() {}, start() { window.__tones++; }, stop() {} }; }
        createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
      };
      window.Notification = class {
        static get permission() { return window.__permission; }
        static async requestPermission() { window.__permissionPrompts++; window.__permission = 'granted'; return 'granted'; }
        constructor(title, options) { this.title = title; this.options = options; window.__notices.push(this); }
        close() { this.closed = true; }
      };
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      Object.defineProperty(window, 'speechSynthesis', { value: {
        getVoices: () => [], speak: utterance => { window.__spoken.push(utterance.text); utterance.onend?.(); }, cancel() {},
      } });
      Object.defineProperty(document, 'hasFocus', { value: () => false });
    }, { permission, audioAllowed });
    await page.route(/\/node_modules\/\.vite\/deps\/@microsoft_signalr\.js/, route => route.fulfill({ contentType: 'application/javascript', body: hubModule }));
    await page.route(/\/node_modules\/\.vite\/deps\/livekit-client\.js/, route => route.fulfill({ contentType: 'application/javascript', body: roomModule }));
    await page.route('**/__session_alerts', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.route('**/api/**', route => {
      assert.equal(route.request().method(), 'GET', 'Never write real orders or payments');
      loads++; return route.fulfill({ json: rows });
    });
    await page.goto(`${base}/__session_alerts`);
    assert.equal(await page.getByRole('button', { name: 'Walkie-talkie', exact: true }).count(), 0);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.waitForFunction(() => window.__rooms.filter(r => r.connected).length === 1);
    assert.equal(await page.evaluate(() => window.__joins), 1, 'StrictMode must not join twice');
    assert.equal(await page.evaluate(() => window.__permissionPrompts), 0, 'Never prompt on mount');
    assert.equal(await page.evaluate(() => window.__tones), 0, 'No activation chime or backlog announcements');
    assert.equal(await page.evaluate(() => window.__microphones.includes(true)), false, 'Login never opens microphone');
    await page.getByRole('button', { name: 'Interaccion', exact: true }).click();
    await page.getByRole('button', { name: 'Solicitudes de mesas', exact: true }).click();
    const sound = page.getByRole('switch', { name: 'Sonido de solicitudes', exact: true });
    await assertEventually(async () => await sound.getAttribute('aria-checked') === 'true');
    await page.getByText('Sin solicitudes pendientes', { exact: true }).waitFor();
    assert.equal(await page.getByRole('switch', { name: 'Notificaciones de escritorio', exact: true }).getAttribute('aria-checked'), permission === 'denied' ? 'false' : 'true');
    assert.equal(await page.evaluate(() => window.__permissionPrompts), permission === 'default' ? 1 : 0);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Walkie-talkie', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Escuchando' }).waitFor();
    await page.evaluate(() => {
      window.__mediaPlays = 0; window.__audioAllowed = false;
      HTMLMediaElement.prototype.play = function () {
        window.__mediaPlays++;
        return window.__audioAllowed ? Promise.resolve() : Promise.reject(new Error('Autoplay blocked'));
      };
      window.__rooms.find(r => r.connected).handlers.track({ kind: 'audio', attach: () => document.createElement('audio') });
    });
    await page.getByRole('status').filter({ hasText: 'Activar audio' }).waitFor();
    await page.getByRole('button', { name: 'Interaccion', exact: true }).click();
    await page.waitForFunction(() => window.__mediaPlays >= 2);
    await page.keyboard.press('Escape');
    const emitState = state => page.evaluate(state => {
      for (const hub of window.__hubs.filter(h => h.started && h.url.endsWith('/voice'))) hub.handlers.get('voice:state')?.(state);
    }, state);
    await emitState({ revision: 1, participants: [], speaker: { identity: 'other', name: 'Mesero' }, leaseId: 'remote' });
    rows = [{ id: 'new', branchId: '11111111-1111-4111-8111-111111111111', tableCode: '5', type: 1, status: 1, requestedAt: new Date().toISOString() }];
    await page.evaluate(row => {
      for (const hub of window.__hubs.filter(h => h.started)) hub.handlers.get('tableService:new-request')?.(row);
    }, rows[0]);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.__tones), 0, 'Walkie retains priority');
    await emitState({ revision: 2, participants: [], speaker: null, leaseId: null });
    await page.waitForFunction(() => window.__tones === 2);
    assert.equal(await page.evaluate(() => window.__notices.length), permission === 'denied' ? 0 : 1);
    for (const close of await page.locator('.ant-notification-notice-close').all()) await close.click();
    await page.locator('.ant-notification-notice').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Solicitudes de mesas', exact: true }).click();
    await page.screenshot({ path: resolve(output, `active-${width}-${permission}.png`) });
    await sound.click();
    if (permission !== 'denied') await page.getByRole('switch', { name: 'Notificaciones de escritorio', exact: true }).click();
    await page.screenshot({ path: resolve(output, `session-${width}-${permission}.png`) });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Interaccion', exact: true }).click();
    await page.getByRole('button', { name: 'Solicitudes de mesas', exact: true }).click();
    assert.equal(await sound.getAttribute('aria-checked'), 'false', 'Manual mute stays off');
    assert.equal(await page.getByRole('switch', { name: 'Notificaciones de escritorio', exact: true }).getAttribute('aria-checked'), 'false');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Walkie-talkie', exact: true }).click();
    await page.getByRole('button', { name: 'Salir del canal', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Interaccion', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__rooms.filter(r => r.connected).length), 0, 'Manual channel exit stays off');
    await page.getByRole('button', { name: 'Salir', exact: true }).click();
    await page.waitForFunction(() => window.__hubs.every(h => !h.started));
    rows = [];
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.waitForFunction(() => window.__rooms.filter(r => r.connected).length === 1);
    await page.getByRole('button', { name: 'Cambiar sucursal', exact: true }).click();
    await page.waitForFunction(() => window.__joins === 3 && window.__rooms.filter(r => r.connected).length === 1);
    assert.equal(await page.evaluate(() => window.__microphones.includes(true)), false);
    await page.getByRole('button', { name: 'Sin permisos', exact: true }).click();
    await page.waitForFunction(() => window.__hubs.every(h => !h.started));
    const finalLoads = loads;
    await page.getByRole('button', { name: 'Interaccion', exact: true }).click();
    await page.waitForTimeout(200);
    assert.equal(loads, finalLoads, 'No listeners or requests after permission revocation');
    assert.deepEqual(errors, []);
    console.log(`Session ${width}px/${permission}: automatic listening/audio/desktop, blocked permissions, walkie priority, manual opt-out, login/branch/permission cleanup passed.`);
    await page.close();
  }
} finally { await browser.close(); }

async function assertEventually(check) {
  for (let i = 0; i < 100; i++) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 50)); }
  throw new Error('Expected active control');
}
