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
