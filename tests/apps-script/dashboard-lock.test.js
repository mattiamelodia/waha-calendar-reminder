'use strict';

// Who is not recognised by Google gets a locked dashboard: the admin key, typed once, stays on the device.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadGas } = require('./harness');

const read = (f) => fs.readFileSync(path.join(__dirname, '../../apps-script', f), 'utf8');
const code = /<script>([\s\S]*)<\/script>/.exec(read('JavaScript.html'))[1];
const STORE = 'appuntamenti-chiave-v1';
const stranger = { userEmail: '', effectiveEmail: 'owner@example.com', props: { ADMIN_SECRET: 'k' } };

test('server: a visitor gets the locked page, without any key in it', () => {
  const page = loadGas(stranger).ctx.doGet({ parameter: { admin: 'wrong' } })._template;
  assert.strictEqual(page.locked, true);
  assert.strictEqual(page.adminKey, '');
});

test('server: the owner gets the open page', () => {
  assert.strictEqual(loadGas().ctx.doGet({ parameter: {} })._template.locked, false);
});

test('page: carries the lock screen and tells the script whether to lock', () => {
  const html = read('Page.html');
  assert.match(html, /id="lock-screen"[^>]*display: none/);
  assert.match(html, /var LOCKED = <\?!= locked \? 'true' : 'false' \?>;/);
});

function open({ locked = true, store = {} } = {}) {
  const elements = {};
  const listeners = {};
  const el = (id) => (elements[id] ||= {
    innerHTML: '', textContent: '', value: '', style: {}, dataset: {}, classList: { add() {}, remove() {} },
    addEventListener(type, fn) { listeners[`${id}:${type}`] = fn; },
  });
  const calls = [];
  const runner = () => {
    const call = {};
    const api = {
      withSuccessHandler(f) { call.ok = f; return api; },
      withFailureHandler(f) { call.fail = f; return api; },
      adminCall(key, name) { calls.push({ ...call, key, name }); },
    };
    return api;
  };
  let ready;
  const ctx = vm.createContext({
    LOCKED: locked,
    ADMIN_KEY: '',
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    document: {
      addEventListener: (type, fn) => { ready = fn; },
      getElementById: el, querySelector: () => null, querySelectorAll: () => [],
    },
    google: { script: { get run() { return runner(); } } },
    console: { log() {}, error() {} },
    setTimeout() {},
    clearTimeout() {},
  });
  vm.runInContext(code, ctx);
  ready();
  const type = (key) => { el('lock-key').value = key; listeners['lock-form:submit']({ preventDefault() {} }); };
  return { calls, store, el, type, names: () => calls.map((c) => c.name) };
}

test('locked: nothing is asked to the server before the key', () => {
  const page = open();
  assert.strictEqual(page.el('lock-screen').style.display, 'flex');
  assert.deepStrictEqual(page.names(), []);
});

test('right key: remembered, screen closed, dashboard loaded with that key', () => {
  const page = open();
  page.type(' k ');
  page.calls[0].ok(true);
  assert.strictEqual(page.store[STORE], 'k');
  assert.strictEqual(page.el('lock-screen').style.display, 'none');
  assert.ok(page.names().includes('getReminderDataForDay'));
  assert.ok(page.calls.every((c) => c.key === 'k'));
});

test('next visit: the remembered key opens the dashboard by itself', () => {
  const page = open({ store: { [STORE]: 'k' } });
  assert.strictEqual(page.calls[0].key, 'k');
  page.calls[0].ok(true);
  assert.strictEqual(page.el('lock-screen').style.display, 'none');
});

test('wrong or changed key: forgotten, with the saved list, and still locked', () => {
  const page = open({ store: { [STORE]: 'old', 'appuntamenti-cache-v1': '{}' } });
  page.calls[0].fail(new Error('Accesso negato.'));
  assert.deepStrictEqual(page.store, {});
  assert.match(page.el('lock-message').textContent, /non valida/);
  assert.strictEqual(page.el('lock-screen').style.display, 'flex');
});

test('no connection: the remembered key is kept', () => {
  const page = open({ store: { [STORE]: 'k' } });
  page.calls[0].fail(new Error('NetworkError'));
  assert.strictEqual(page.store[STORE], 'k');
  assert.match(page.el('lock-message').textContent, /Riprova/);
});

test('owner: no lock screen, the dashboard loads at once', () => {
  const page = open({ locked: false });
  assert.notStrictEqual(page.el('lock-screen').style.display, 'flex');
  assert.ok(page.names().includes('getReminderDataForDay'));
  assert.ok(page.names().includes('getSalonSettings'));
});
