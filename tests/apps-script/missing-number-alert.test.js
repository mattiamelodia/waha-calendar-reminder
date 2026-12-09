'use strict';

// At 8:30 the operator gets a WhatsApp with the names of tomorrow's and the day after's clients without a usable number.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadGas } = require('./harness');

const HEADER = ['ID Appuntamento', 'Nome Cliente', 'Telefono', 'Data', 'Ora'];
const PROPS = {
  WEBHOOK_URL: 'https://waha.example.com/', WEBHOOK_SECRET: 'k', ALERT_NUMBER: '347 000 1111',
  GOTIFY_URL: 'https://gotify.example.com', GOTIFY_TOKEN: 't',
};
const NOW = new Date(2026, 9, 4, 8, 30);

function run(rows, props = PROPS, extra = {}) {
  const gas = loadGas({ now: NOW, props: { ...props }, sheets: { CACHED_APPOINTMENTS_SHEET_NAME: [HEADER, ...rows] }, ...extra });
  gas.ctx.checkTomorrowNumbers();
  const sent = gas.state.fetches.filter((f) => f.url === 'https://waha.example.com/api/sendText').map((f) => JSON.parse(f.options.payload));
  return { ...gas, sent };
}

const ROWS = [
  ['a', 'Sara Verdi', '', '2026-10-05', '17:30'],
  ['b', 'Mario Rossi', '393471234567', '2026-10-05', '10:00'],
  ['c', 'Anna Rossi', 'N/A', '2026-10-06', '15:45'],
  ['d', 'Luca Neri', '12', '2026-10-06', '10:00'],
  ['e', 'Troppo Avanti', '', '2026-10-07', '10:00'],
  ['f', 'Di Oggi', '', '2026-10-04', '18:00'],
];

test('one WhatsApp to the operator, with names and times of both days in order', () => {
  const { sent } = run(ROWS);
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].chatId, '393470001111@c.us');
  assert.strictEqual(sent[0].session, 'default');
  assert.strictEqual(sent[0].text,
    '⚠️ Appuntamenti senza numero\nDomani: Sara Verdi (17:30)\nDopodomani: Luca Neri (10:00), Anna Rossi (15:45)\nAggiungi il numero nei Contatti Google.');
});

test('Gotify gets the counts only, no names', () => {
  const { state } = run(ROWS);
  assert.strictEqual(state.gotify.length, 1);
  assert.strictEqual(state.gotify[0].message, '⚠️ 1 appuntamenti di domani senza numero, 2 di dopodomani');
});

test('only the day after tomorrow is missing', () => {
  const { sent, state } = run([ROWS[2]]);
  assert.match(sent[0].text, /^⚠️ Appuntamenti senza numero\nDopodomani: Anna Rossi \(15:45\)\n/);
  assert.strictEqual(state.gotify[0].message, '⚠️ 1 appuntamenti di dopodomani senza numero');
});

test('everybody has a number: silence', () => {
  const { sent, state } = run([ROWS[1]]);
  assert.strictEqual(sent.length + state.gotify.length, 0);
});

test('no alert number: Gotify still works, no WhatsApp', () => {
  const { sent, state } = run(ROWS, { ...PROPS, ALERT_NUMBER: '' });
  assert.strictEqual(sent.length, 0);
  assert.strictEqual(state.gotify.length, 1);
});

test('without Gotify the WhatsApp still goes out', () => {
  const { GOTIFY_URL, GOTIFY_TOKEN, ...noGotify } = PROPS;
  assert.strictEqual(run(ROWS, noGotify).sent.length, 1);
});

test('running twice the same morning sends once', () => {
  const first = run(ROWS);
  first.ctx.checkTomorrowNumbers();
  assert.strictEqual(first.state.fetches.filter((f) => f.url.endsWith('/api/sendText')).length, 1);
});

test('settings: the alert number is saved and read back', () => {
  const { ctx } = loadGas();
  ctx.adminCall('', 'saveSalonSettings', [{ alertNumber: ' 347 000 1111 ' }]);
  assert.strictEqual(ctx.adminCall('', 'getSalonSettings', []).alertNumber, '347 000 1111');
});

test('saving a number creates the 8:30 trigger once; saving none creates nothing', () => {
  const { ctx, state } = loadGas();
  const alerts = () => state.triggers.filter((t) => t.handler === 'checkTomorrowNumbers').length;
  ctx.adminCall('', 'saveSalonSettings', [{ alertNumber: '' }]);
  assert.strictEqual(alerts(), 0);
  ctx.adminCall('', 'saveSalonSettings', [{ alertNumber: '3470001111' }]);
  ctx.adminCall('', 'saveSalonSettings', [{ alertNumber: '3470001111' }]);
  assert.strictEqual(alerts(), 1);
});

test('settings page has the field and sends it', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '../../apps-script', f), 'utf8');
  assert.match(read('Page.html'), /id="setting-alert-number"/);
  assert.match(read('JavaScript.html'), /alertNumber:/);
  assert.match(read('JavaScript.html'), /settings\.alertNumber/);
});
