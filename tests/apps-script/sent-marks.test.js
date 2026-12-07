'use strict';

// "Already sent" marks live until the appointment has passed.

const test = require('node:test');
const assert = require('node:assert');
const { loadGas } = require('./harness');

const ID = 'ev@google.com';
const marks = (id) => ({ [id]: 'true', [`confirm_${id}`]: 'true', [`final_${id}`]: 'true', [`EVENT_CONFIRM_${id}`]: 'tok' });
const NOW = new Date(2026, 9, 5, 3, 0);
const token = JSON.stringify({ eventId: ID, status: 'pending', createdAt: NOW.getTime() });

function cleanup(start) {
  const { ctx, state } = loadGas({
    now: NOW,
    props: { ...marks(ID), CONFIRM_tok: token },
    events: start ? [{ id: ID, title: 'Mario Rossi', start }] : [],
  });
  ctx.cleanupSentStatusProperties();
  return Object.keys(marks(ID)).filter((k) => k in state.props);
}

for (const [when, day] of [['later today', 5], ['tomorrow', 6], ['in three days', 8]]) {
  test(`appointment ${when}: marks are kept`, () => {
    assert.deepStrictEqual(cleanup(new Date(2026, 9, day, 11, 0)), Object.keys(marks(ID)));
  });
}

test('appointment of yesterday: marks are removed', () => {
  assert.deepStrictEqual(cleanup(new Date(2026, 9, 4, 11, 0)), []);
});

test('deleted appointment: marks are removed', () => {
  assert.deepStrictEqual(cleanup(null), []);
});

test('a request sent by hand is not repeated by the next automatic run', () => {
  const base = {
    props: { WEBHOOK_URL: 'https://w.example.com', WEBHOOK_SECRET: 'k', SHORTEN_CONFIRMATION_URLS: 'false' },
    events: [{ id: ID, title: 'Mario Rossi', start: new Date(2026, 9, 6, 11, 0) }],
    sheets: {
      CACHED_APPOINTMENTS_SHEET_NAME: [['i', 'n', 't', 'd', 'o'], [ID, 'Mario Rossi', '393471234567', '2026-10-06', '11:00']],
    },
  };
  const manual = loadGas(base);
  manual.ctx.adminCall('', 'sendSingleReminderViaWaha', [ID, 'confirm']);
  const night = loadGas({ ...base, now: NOW, props: manual.state.props });
  night.ctx.cleanupSentStatusProperties();
  const morning = loadGas({ ...base, now: new Date(2026, 9, 5, 9, 0), props: night.state.props });
  morning.ctx.sendAutomaticReminders();
  assert.strictEqual(morning.state.fetches.filter((f) => f.url.endsWith('/api/sendText')).length, 0);
});

const sendable = {
  props: { WEBHOOK_URL: 'https://w.example.com', WEBHOOK_SECRET: 'k', ENABLE_CONFIRMATION_LINKS: 'false' },
  events: [{ id: ID, title: 'Mario Rossi', start: new Date(2026, 9, 5, 11, 0) }],
  sheets: {
    CACHED_APPOINTMENTS_SHEET_NAME: [['i', 'n', 't', 'd', 'o'], [ID, 'Mario Rossi', '393471234567', '2026-10-05', '11:00']],
  },
};

test('the automatic final reminder shows as sent in the dashboard', () => {
  const { ctx } = loadGas(sendable);
  ctx.sendAutomaticReminders();
  assert.strictEqual(ctx.adminCall('', 'getReminderDataForDay', ['tomorrow'])[0].sent, true);
});

for (const key of [`confirm_${ID}`, `final_${ID}`]) {
  test(`a mark stored only as ${key.split('_')[0]} shows as sent`, () => {
    const { ctx } = loadGas({ ...sendable, props: { ...sendable.props, [key]: 'true' } });
    assert.strictEqual(ctx.adminCall('', 'getReminderDataForDay', ['tomorrow'])[0].sent, true);
  });
}

test('removing the tick clears every sent mark', () => {
  const { ctx, state } = loadGas({ props: marks(ID) });
  ctx.adminCall('', 'updateSentStatus', [ID, false]);
  assert.deepStrictEqual(Object.keys(state.props).filter((k) => k.endsWith(ID)), [`EVENT_CONFIRM_${ID}`]);
});

test('a WhatsApp error reaches the alert with the reason given by the server', () => {
  const { ctx, state } = loadGas({
    ...sendable,
    props: { ...sendable.props, GOTIFY_URL: 'https://g.example.com', GOTIFY_TOKEN: 't' },
    fetchResponse: (url) => ({
      getResponseCode: () => (url.endsWith('/api/sendText') ? 422 : 200),
      getContentText: () => 'session not started',
    }),
  });
  ctx.sendAutomaticReminders();
  const alert = state.fetches.find((f) => f.url.startsWith('https://g.example.com'));
  assert.match(JSON.stringify(alert.options), /HTTP 422: session not started/);
});
