'use strict';

// Client cards and the history sheet.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const code = /<script>([\s\S]*)<\/script>/.exec(
  fs.readFileSync(path.join(__dirname, '../../apps-script/JavaScript.html'), 'utf8'))[1];

function open() {
  const elements = {};
  const el = (id) => (elements[id] ||= {
    innerHTML: '', textContent: '', value: '', style: {}, dataset: {}, listeners: {}, classList: { add() {}, remove() {} },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
  });
  const calls = [];
  const runner = () => {
    const call = {};
    const api = {
      withSuccessHandler(f) { call.ok = f; return api; },
      withFailureHandler(f) { call.fail = f; return api; },
      adminCall(key, name, args) { calls.push({ ...call, name, args }); },
    };
    return api;
  };
  const now = new Date('2026-12-07T10:00:00').getTime();
  class FakeDate extends Date {
    constructor(...a) { super(...(a.length ? a : [now])); }
  }
  const ctx = vm.createContext({
    Date: FakeDate,
    document: { addEventListener() {}, getElementById: el, querySelector: () => null, querySelectorAll: () => [] },
    google: { script: { get run() { return runner(); } } },
    console: { log() {}, error() {}, warn() {} },
    setTimeout() {}, clearTimeout() {},
  });
  vm.runInContext(code, ctx);
  const show = (...clients) => ctx.displayClients({ clients, currentPage: 1, totalPages: 1, totalClients: clients.length });
  const tap = (dataset) => el('clients-content').listeners.click.forEach((fn) =>
    fn({ target: { closest: (sel) => (sel === '.client-card' ? { dataset } : null) } }));
  return { ctx, el, calls, show, tap, list: () => el('clients-content').innerHTML };
}

const anna = { name: 'Anna Maria Verdi', formattedPhone: '+39 347 123 4567', lastVisit: '2026-12-02', totalVisits: '5' };

test('card: initials, phone, last visit as dd/mm/yyyy and number of appointments', () => {
  const page = open();
  page.show(anna);
  assert.match(page.list(), /class="avatar[^"]*">AV</);
  assert.match(page.list(), /\+39 347 123 4567/);
  assert.match(page.list(), /Ultima visita 02\/12\/2026/);
  assert.match(page.list(), />5 appuntamenti</);
});

test('card: one appointment, no visit yet, no phone', () => {
  const page = open();
  page.show({ name: 'Sara', formattedPhone: '', lastVisit: '', totalVisits: '1' });
  assert.match(page.list(), />1 appuntamento</);
  assert.match(page.list(), /Nessuna visita/);
  assert.match(page.list(), /Senza telefono/);
});

test('one tap asks the history once, even after the list was redrawn', () => {
  const page = open();
  page.show(anna);
  page.show(anna);
  page.tap({ name: anna.name, phone: anna.formattedPhone });
  assert.strictEqual(page.calls.length, 1);
});

test('a client without phone has a history too', () => {
  const page = open();
  page.show(anna);
  page.tap({ name: 'Sara', phone: '' });
  assert.strictEqual(page.calls[0].name, 'getClientHistory');
});

test('history: upcoming first (soonest on top), then past (latest on top)', () => {
  const page = open();
  page.ctx.populateHistoryPopup('Anna', [
    { date: '03/01/2026', time: '09:00' }, { date: '20/12/2026', time: '10:00' },
    { date: '02/12/2026', time: '11:00' }, { date: '07/12/2026', time: '15:00' },
  ]);
  const html = page.el('modal-history-content').innerHTML;
  const order = [...html.matchAll(/In programma|Passati|\d\d:00/g)].map((m) => m[0]);
  assert.deepStrictEqual(order, ['In programma', '15:00', '10:00', 'Passati', '11:00', '09:00']);
  assert.match(html, /<b>7<\/b><span>dic<\/span>/);
  assert.match(html, /lunedì/);
});

test('touching outside still closes the sheet after a touch inside', () => {
  const page = open();
  page.ctx.showHistoryPopup('Anna', '');
  const modal = page.el('history-modal');
  modal.onclick({ target: {} });
  assert.strictEqual(modal.style.display, 'flex');
  modal.onclick({ target: modal });
  assert.strictEqual(modal.style.display, 'none');
});

// Chrome on Android opens a Google search panel when selectable text is tapped.
for (const file of ['apps-script/Stylesheet.html', 'pwa/index.html']) {
  test(`${file}: text cannot be selected, fields still can`, () => {
    const css = fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
    assert.match(css, /body \{[^}]*\n?\s*-webkit-user-select: none; user-select: none;/);
    assert.match(css, /input, textarea \{ -webkit-user-select: text; user-select: text; \}/);
  });
}
