'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { loadGas } = require('./harness');

const EVENT = { id: 'ev1', title: 'Mario Rossi', start: new Date(2026, 9, 5, 11, 0) };
const LEGACY = ['ALL_CLIENTS_SHEET_NAME', 'ALL_APPOINTMENTS_SHEET_NAME', 'CACHED_APPOINTMENTS_SHEET_NAME'];

function sync(opts) {
  const run = loadGas({ events: [EVENT], ...opts });
  run.ctx.syncAppointmentsFromCalendar(true);
  return run.state.sheets;
}

test('new spreadsheet: tabs get the documented names, with headers and matching formulas', () => {
  const sheets = sync({ sheets: {} });
  assert.deepStrictEqual(Object.keys(sheets).sort(), ['CachePromemoria', 'Clienti', 'Storico']);
  assert.strictEqual(sheets.CachePromemoria[0].join('|'), 'ID Appuntamento|Nome Cliente|Telefono|Data|Ora');
  assert.match(sheets.Clienti[1][3], /COUNTIF\('Storico'!B:B/);
});

test('existing installation: the old long-named tabs keep being used', () => {
  const sheets = sync({
    sheets: {
      ALL_CLIENTS_SHEET_NAME: [['Nome', 'Telefono', 'Ultimo', 'Totale']],
      ALL_APPOINTMENTS_SHEET_NAME: [['ID', 'Nome', 'Data', 'Ora']],
      CACHED_APPOINTMENTS_SHEET_NAME: [['ID', 'Nome', 'Telefono', 'Data', 'Ora']],
      Clienti: [['Nome']],
    },
  });
  assert.deepStrictEqual(Object.keys(sheets).sort(), [...LEGACY, 'Clienti'].sort());
  assert.strictEqual(sheets.ALL_CLIENTS_SHEET_NAME[1][0], 'Mario Rossi');
  assert.match(sheets.ALL_CLIENTS_SHEET_NAME[1][3], /'ALL_APPOINTMENTS_SHEET_NAME'!B:B/);
  assert.strictEqual(sheets.Clienti.length, 1);
});

test('a tab name set in the script properties is honoured', () => {
  const sheets = sync({ sheets: {}, props: { ALL_CLIENTS_SHEET_NAME: 'Rubrica' } });
  assert.strictEqual(sheets.Rubrica[1][0], 'Mario Rossi');
});

test('dashboard WhatsApp link: placeholders are filled even without a saved template', () => {
  const { ctx } = loadGas({
    props: { ENABLE_CONFIRMATION_LINKS: 'false' },
    sheets: { CachePromemoria: [['h', 'h', 'h', 'h', 'h'], ['ev1', 'Mario Rossi', '393471234567', '2026-10-05', '11:00']] },
  });
  const text = decodeURIComponent(ctx.getReminderDataForDay_('tomorrow')[0].link);
  assert.match(text, /Mario/);
  assert.match(text, /11:00/);
  assert.doesNotMatch(text, /\[|%[A-Z]+%/);
});
