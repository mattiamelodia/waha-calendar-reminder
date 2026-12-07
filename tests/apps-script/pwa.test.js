'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadGas } = require('./harness');

const PWA = path.join(__dirname, '../../pwa');
const read = (f) => fs.readFileSync(path.join(PWA, f), 'utf8');

test('manifest: installable, with icons that really have the declared size', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.strictEqual(manifest.display, 'standalone');
  assert.strictEqual(manifest.short_name, 'Appuntamenti');
  for (const icon of manifest.icons) {
    const png = fs.readFileSync(path.join(PWA, icon.src));
    assert.strictEqual(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
  }
});

test('service worker: every file it caches exists', () => {
  const files = JSON.parse(/const FILE = (\[.*\]);/.exec(read('sw.js'))[1].replace(/'/g, '"'));
  for (const f of files.filter((f) => f !== './')) assert.ok(fs.existsSync(path.join(PWA, f)), f);
});

test('shell: the repository holds a placeholder, never a real deployment address', () => {
  assert.match(read('index.html'), /const APP = '__URL_EXEC__';/);
  assert.doesNotMatch(read('index.html'), /macros\/s\/\w{20,}/);
});

test('dashboard: uses the icon set in ICON_URL, confirmation pages do not', () => {
  const url = 'https://icons.example.com/icona-192.png';
  const { ctx } = loadGas({ props: { ICON_URL: url } });
  assert.strictEqual(ctx.doGet({ parameter: {} })._favicon, url);
  assert.strictEqual(ctx.doGet({ parameter: { token: 'x' } })._favicon, undefined);
});

// Runs the page script with a fake browser; `becomeApp` is Chrome moving the open tab into the app window.
function openPage(standalone) {
  const visited = [];
  let onChange = () => {};
  const mode = { matches: standalone, addEventListener: (type, fn) => { onChange = fn; } };
  const element = () => ({ classList: { add() {}, remove() {} }, addEventListener() {} });
  require('node:vm').runInNewContext(/<script>([\s\S]*)<\/script>/.exec(read('index.html'))[1], {
    document: { body: element(), getElementById: element },
    navigator: { userAgent: 'Linux' },
    matchMedia: () => mode,
    location: { replace: (url) => visited.push(url) },
    requestAnimationFrame: (draw) => draw(),
    addEventListener() {},
  });
  const settle = () => new Promise((done) => setImmediate(done));
  const becomeApp = () => { mode.matches = true; onChange({ matches: true }); return settle(); };
  return { visited, settle, becomeApp };
}

test('shell: opened as an app it goes straight to the dashboard', async () => {
  const page = openPage(true);
  await page.settle();
  assert.deepStrictEqual(page.visited, ['__URL_EXEC__']);
});

test('shell: a tab that becomes the app after installing goes to the dashboard without reloading', async () => {
  const page = openPage(false);
  await page.settle();
  assert.deepStrictEqual(page.visited, []);
  await page.becomeApp();
  assert.deepStrictEqual(page.visited, ['__URL_EXEC__']);
});

test('iPhone: a 180 px home screen icon without transparency, also kept offline', () => {
  assert.match(read('index.html'), /<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon\.png">/);
  const png = fs.readFileSync(path.join(PWA, 'apple-touch-icon.png'));
  assert.strictEqual(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, '180x180');
  assert.strictEqual(png[25], 2, 'PNG colour type 2 = RGB, no alpha');
  assert.match(read('sw.js'), /'apple-touch-icon\.png'/);
});

// Safari drops downloads still running when the page leaves for Google: the start-up logo must be in the page.
test('iPhone: the start-up screen needs no download to show the logo', () => {
  const splash = /<div class="carica">([\s\S]*?)<\/div>/.exec(read('index.html'))[1];
  assert.match(splash, /<svg\b/);
  assert.doesNotMatch(splash, /<img\b/);
});

test('welcome page: description, one main area and the big logo loaded first', () => {
  const html = read('index.html');
  assert.match(html, /<meta name="description" content="[^"]{20,}">/);
  assert.strictEqual((html.match(/<main\b/g) || []).length, 1);
  assert.match(/<main>([\s\S]*)<\/main>/.exec(html)?.[1] || '', /<img src="icona-192\.png" alt="" fetchpriority="high"/);
});
