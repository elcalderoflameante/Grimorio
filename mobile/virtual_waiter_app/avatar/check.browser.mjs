import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(resolve('.tmp/pos-browser-tools/node_modules/playwright/index.mjs')).href);
const output = resolve('.tmp/kiosk-avatar');
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const [width, height] of [[170, 190], [390, 250], [1024, 600]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [], network = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (request.url().startsWith('http')) network.push(request.url()); });
    await page.goto(pathToFileURL(resolve('mobile/virtual_waiter_app/assets/avatar/index.html')).href);
    await page.waitForSelector('canvas[data-ready="true"]');
    const frame = await page.locator('canvas').getAttribute('data-frame');
    await page.waitForTimeout(150);
    assert.notEqual(await page.locator('canvas').getAttribute('data-frame'), frame);
    const pixels = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      const gl = canvas.getContext('webgl2');
      const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let visible = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) visible++;
      return visible / (pixels.length / 4);
    });
    assert.ok(pixels > .04 && pixels < .85, `Model framing ${width}: ${pixels}`);
    await page.evaluate(() => window.brasaPose({ speaking: true, beat: 4 }));
    await page.waitForTimeout(120);
    assert.ok(Number(await page.locator('canvas').getAttribute('data-mouth')) > 0);
    await page.evaluate(() => window.brasaPose({ speaking: false, listening: true }));
    await page.waitForTimeout(80);
    assert.equal(Number(await page.locator('canvas').getAttribute('data-mouth')), 0);
    await page.screenshot({ path: resolve(output, `avatar-${width}.png`) });
    await page.evaluate(() => window.brasaPose({ active: false }));
    await page.waitForTimeout(80);
    const paused = await page.locator('canvas').getAttribute('data-frame');
    await page.waitForTimeout(100);
    assert.equal(await page.locator('canvas').getAttribute('data-frame'), paused);
    assert.deepEqual(errors, []); assert.deepEqual(network, []);
    await page.close();
  }
  console.log('Avatar: local assets, nonblank/framed pixels, movement, mouth and pause passed at 170/390/1024px.');
} finally { await browser.close(); }
