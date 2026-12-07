'use strict';

// The cache sheet holds names without [OK]/[SPOSTARE]: the status lives on the calendar event.

const test = require('node:test');
const assert = require('node:assert');
const { loadGas } = require('./harness');

function send(title, props) {
  const { ctx, state } = loadGas({
    props: {
      WEBHOOK_URL: 'https://waha.example.com',
      WEBHOOK_SECRET: 'k',
      ENABLE_CONFIRMATION_LINKS: 'false',
      SHORTEN_CONFIRMATION_URLS: 'false',
      ...props,
    },
    events: [{ id: 'ev1', title, start: new Date(2026, 9, 5, 11, 0) }],
    sheets: {
      CACHED_APPOINTMENTS_SHEET_NAME: [
        ['ID', 'Nome', 'Telefono', 'Data', 'Ora'],
        ['ev1', 'Mario Rossi', '393471234567', '2026-10-05', '11:00'],
      ],
    },
  });
  ctx.sendAutomaticReminders();
  return state.fetches.filter((f) => f.url.endsWith('/api/sendText')).length;
}

test('no final reminder to a client who asked to move', () => {
  assert.strictEqual(send('[SPOSTARE] Mario Rossi'), 0);
});

test('no confirmation request for an event marked [ANNULLATO]', () => {
  assert.strictEqual(send('[ANNULLATO] Mario Rossi', { ENABLE_CONFIRMATION_LINKS: 'true', FINAL_REMINDER_ENABLED: 'false' }), 0);
});

test('"only confirmed": a confirmed client gets the final reminder', () => {
  assert.strictEqual(send('[OK] Mario Rossi', { FINAL_REMINDER_ONLY_CONFIRMED: 'true' }), 1);
});

test('"only confirmed": an unanswered client does not', () => {
  assert.strictEqual(send('Mario Rossi', { FINAL_REMINDER_ONLY_CONFIRMED: 'true' }), 0);
});

test('control: an unmarked appointment is sent in both phases', () => {
  assert.strictEqual(send('Mario Rossi'), 1);
  assert.strictEqual(send('Mario Rossi', { ENABLE_CONFIRMATION_LINKS: 'true', FINAL_REMINDER_ENABLED: 'false' }), 1);
});
