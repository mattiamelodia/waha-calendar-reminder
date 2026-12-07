'use strict';

// The dashboard shows the last saved list at once, read-only, while it asks the server for fresh data.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const code = /<script>([\s\S]*)<\/script>/.exec(
  fs.readFileSync(path.join(__dirname, '../../apps-script/JavaScript.html'), 'utf8'))[1];

const APP = { id: 'ev1', name: 'Mario Rossi', date: '05/10/2026', time: '11:00', number: '393471234567',
  link: 'https://wa.me/393471234567?text=x', sent: false, confirmationLinksEnabled: true, finalReminderEnabled: true };

function open({ store = {}, today = '2026-10-04T10:00:00', brokenStorage = false } = {}) {
  const elements = {};
  const el = (id) => (elements[id] ||= { innerHTML: '', textContent: '', style: {}, dataset: {}, classList: { add() {}, remove() {} } });
  const calls = [];
  function runner() {
    const call = {};
    const api = {
      withSuccessHandler(f) { call.ok = f; return api; },
      withFailureHandler(f) { call.fail = f; return api; },
      adminCall(key, name, args) { calls.push({ ...call, name, args }); },
    };
    return api;
  }
  const now = new Date(today).getTime();
  class FakeDate extends Date {
    constructor(...a) { super(...(a.length ? a : [now])); }
  }
  const localStorage = {
    getItem: (k) => { if (brokenStorage) throw new Error('denied'); return k in store ? store[k] : null; },
    setItem: (k, v) => { if (brokenStorage) throw new Error('denied'); store[k] = String(v); },
    removeItem: (k) => { if (brokenStorage) throw new Error('denied'); delete store[k]; },
  };
  const ctx = vm.createContext({
    Date: FakeDate,
    localStorage,
    document: { addEventListener() {}, getElementById: el, querySelector: () => null, querySelectorAll: () => [] },
    google: { script: { get run() { return runner(); } } },
    console: { log() {}, error() {} },
    setTimeout() {},
    clearTimeout() {},
  });
  vm.runInContext(code, ctx);
  return { ctx, calls, store, list: () => el('reminders-content').innerHTML };
}

function visited() {
  const page = open();
  page.ctx.loadAppointments('tomorrow');
  page.calls[0].ok([APP]);
  return page.store;
}

test('first visit: loading message, then the fresh list with active buttons', () => {
  const page = open();
  page.ctx.loadAppointments('tomorrow');
  assert.match(page.list(), /Caricamento/);
  page.calls[0].ok([APP]);
  assert.match(page.list(), /Mario Rossi/);
  assert.doesNotMatch(page.list(), /disabled/);
});

test('next visit: the saved list appears at once, with every control disabled', () => {
  const page = open({ store: visited() });
  page.ctx.loadAppointments('tomorrow');
  assert.match(page.list(), /Mario Rossi/);
  assert.match(page.list(), /Aggiorno/);
  const controls = page.list().match(/<(button|input)\b[\s\S]*?>/g);
  assert.strictEqual(controls.length, 3);
  for (const control of controls) assert.match(control, /\sdisabled[\s>]/);
  assert.strictEqual(page.calls[0].name, 'getReminderDataForDay');
});

test('phone numbers and message links are not saved on the device', () => {
  const saved = JSON.stringify(visited());
  assert.match(saved, /Mario Rossi/);
  assert.doesNotMatch(saved, /393471234567|wa\.me/);
});

test('a list saved on another day is not shown', () => {
  const page = open({ store: visited(), today: '2026-10-05T08:00:00' });
  page.ctx.loadAppointments('tomorrow');
  assert.doesNotMatch(page.list(), /Mario Rossi/);
});

test('refresh fails: the saved list stays, read-only, with a warning', () => {
  const page = open({ store: visited() });
  page.ctx.loadAppointments('tomorrow');
  page.calls[0].fail(new Error('offline'));
  assert.match(page.list(), /Mario Rossi/);
  assert.match(page.list(), /Impossibile aggiornare/);
  assert.match(page.list(), /disabled/);
});

test('a late answer for a day no longer selected does not replace the list', () => {
  const page = open();
  page.ctx.loadAppointments('today');
  page.ctx.loadAppointments('tomorrow');
  page.calls[1].ok([APP]);
  page.calls[0].ok([{ ...APP, name: 'Anna Verdi' }]);
  assert.match(page.list(), /Mario Rossi/);
});

for (const [action, run] of [
  ['sending a message', (c) => c.handleWahaDirectSend({ preventDefault() {}, stopPropagation() {} }, 'ev1', 'confirm')],
  ['ticking "Inviato"', (c) => c.updateSentStatus('ev1', true)],
  ['forcing a sync', (c) => c.triggerSync()],
]) {
  test(`${action} discards the saved list`, () => {
    const page = open({ store: visited() });
    assert.notDeepStrictEqual(page.store, {}, 'something was saved');
    run(page.ctx);
    assert.deepStrictEqual(page.store, {});
  });
}

test('storage not available: the dashboard works online', () => {
  const page = open({ brokenStorage: true });
  page.ctx.loadAppointments('tomorrow');
  page.calls[0].ok([APP]);
  assert.match(page.list(), /Mario Rossi/);
});

test('appointment card: the time stands alone and the buttons speak Italian', () => {
  const page = open();
  page.ctx.loadAppointments('tomorrow');
  page.calls[0].ok([APP]);
  assert.match(page.list(), /<div class="ora">11:00<\/div>/);
  assert.doesNotMatch(page.list(), /alle 11:00|1-Click Confirm|>Ricordo</);
  assert.match(page.list(), /<span>Chiedi conferma<\/span>/);
  assert.match(page.list(), /<span>Ricorda<\/span>/);
});

test('navigation: the two sections have a written name and the gear a spoken one', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../apps-script/Page.html'), 'utf8');
  assert.match(html, /<span>Agenda<\/span>/);
  assert.match(html, /<span>Clienti<\/span>/);
  assert.match(html, /id="open-settings-btn"[^>]*aria-label="Impostazioni"/);
});
