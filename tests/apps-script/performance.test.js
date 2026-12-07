'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { loadGas } = require('./harness');

const CLIENTS_HEADER = ['Nome', 'Telefono', 'Ultimo Appuntamento', 'Appuntamenti Totali'];
const APPOINTMENTS_HEADER = ['ID Appuntamento', 'Nome Cliente', 'Data', 'Ora'];
const CACHE_HEADER = ['ID Appuntamento', 'Nome Cliente', 'Telefono', 'Data', 'Ora'];

const CLIENTS = 'ALL_CLIENTS_SHEET_NAME';
const APPOINTMENTS = 'ALL_APPOINTMENTS_SHEET_NAME';
const CACHE = 'CACHED_APPOINTMENTS_SHEET_NAME';

function emptySheets() {
  return {
    [CLIENTS]: [CLIENTS_HEADER],
    [APPOINTMENTS]: [APPOINTMENTS_HEADER],
    [CACHE]: [CACHE_HEADER],
  };
}

test('(a) getClientSheet_ reuses spreadsheet handle: 5 calls -> state.openByIdCalls === 1', () => {
  const { ctx, state } = loadGas({ props: { SHEET_ID: 'fake-id' } });
  for (let i = 0; i < 5; i++) {
    ctx.getClientSheet_(CLIENTS);
  }
  assert.strictEqual(state.openByIdCalls, 1);
});

test('(b) quickCheckSync_() with cache equal to calendar -> state.writes === 0', () => {
  const now = new Date('2026-10-04T10:00:00+02:00');
  const evt = { id: 'evt-1@google.com', title: 'Maria Bianchi', start: new Date('2026-10-05T10:30:00+02:00') };
  const { ctx, state } = loadGas({
    now,
    events: [evt],
    sheets: {
      [CLIENTS]: [CLIENTS_HEADER, ['Maria Bianchi', '393471234567', '', '']],
      [APPOINTMENTS]: [APPOINTMENTS_HEADER, ['evt-1@google.com', 'Maria Bianchi', '2026-10-05', '10:30']],
      [CACHE]: [CACHE_HEADER, ['evt-1@google.com', 'Maria Bianchi', '393471234567', '2026-10-05', '10:30']],
    },
  });

  const res = ctx.quickCheckSync_();
  assert.strictEqual(res, false);
  assert.strictEqual(state.writes, 0);
});

test('(c) 20 phone updates -> batch update on clients sheet with setColumnValues_', () => {
  const clientRows = [CLIENTS_HEADER];
  const updates = new Map();
  for (let i = 1; i <= 20; i++) {
    clientRows.push([`Cliente ${i}`, '', '', '']);
    updates.set(i + 1, `3934700000${String(i).padStart(2, '0')}`);
  }

  const { ctx, state } = loadGas({
    sheets: {
      [CLIENTS]: clientRows,
    },
  });

  const sheet = ctx.getClientSheet_(CLIENTS);
  state.setValuesCalls = 0; // reset counter

  ctx.setColumnValues_(sheet, 2, updates);

  assert.strictEqual(state.setValuesCalls, 1);
  for (let i = 1; i <= 20; i++) {
    assert.strictEqual(state.sheets[CLIENTS][i][1], `3934700000${String(i).padStart(2, '0')}`);
  }
});

test('(d) 10 new appointments -> single setValues via appendRows_', () => {
  const { ctx, state } = loadGas({
    sheets: emptySheets(),
  });

  const sheet = ctx.getClientSheet_(APPOINTMENTS);
  state.setValuesCalls = 0;

  const newRows = [];
  for (let i = 1; i <= 10; i++) {
    newRows.push([`evt-${i}`, `Cliente ${i}`, '2026-10-05', '10:00']);
  }

  ctx.appendRows_(sheet, newRows);
  assert.strictEqual(state.setValuesCalls, 1);
  assert.strictEqual(state.sheets[APPOINTMENTS].length, 11);
});

test('(e) getSentIds_() matches getSentStatus_ for present and absent keys', () => {
  const { ctx } = loadGas({
    props: {
      'evt-1@google.com': 'SENT',
      'evt-2@google.com': 'SENT',
      'OTHER_KEY': 'val',
    },
  });

  const sentIds = ctx.getSentIds_();
  assert.strictEqual(sentIds.constructor.name, 'Set');
  assert.strictEqual(sentIds.has('evt-1@google.com'), ctx.getSentStatus_('evt-1@google.com'));
  assert.strictEqual(sentIds.has('evt-2@google.com'), ctx.getSentStatus_('evt-2@google.com'));
  assert.strictEqual(sentIds.has('evt-3@google.com'), ctx.getSentStatus_('evt-3@google.com'));
});

test('(f) recordRun_ aggregates runs, ms and errors in RUNSTATS_<yyyy-MM-dd>', () => {
  const { ctx, state } = loadGas({
    now: new Date('2026-10-04T12:00:00+02:00'),
  });

  ctx.recordRun_('sync', 150, true);
  ctx.recordRun_('sync', 250, false);
  ctx.recordRun_('sync', 100, true);

  const statsJson = state.props['RUNSTATS_2026-10-04'];
  assert.ok(statsJson, 'RUNSTATS_2026-10-04 must exist');
  const stats = JSON.parse(statsJson);

  assert.strictEqual(stats.runs, 3);
  assert.strictEqual(stats.ms, 500);
  assert.strictEqual(stats.errors, 1);
});

test('logDebug_: only writes to Logger when DEBUG_LOG is true', () => {
  const gasOff = loadGas({ props: { DEBUG_LOG: 'false' } });
  gasOff.ctx.logDebug_('invisible debug');
  assert.strictEqual(gasOff.state.logs.length, 0);

  const gasOn = loadGas({ props: { DEBUG_LOG: 'true' } });
  gasOn.ctx.logDebug_('visible debug');
  assert.strictEqual(gasOn.state.logs.length, 1);
  assert.strictEqual(gasOn.state.logs[0], 'visible debug');
});

test('isQuietHours_: returns true during night hours (22:00-06:59) and false during day (07:00-21:59)', () => {
  const { ctx } = loadGas();
  assert.strictEqual(ctx.isQuietHours_(new Date('2026-10-04T02:00:00+02:00')), true);
  assert.strictEqual(ctx.isQuietHours_(new Date('2026-10-04T06:59:00+02:00')), true);
  assert.strictEqual(ctx.isQuietHours_(new Date('2026-10-04T22:00:00+02:00')), true);
  assert.strictEqual(ctx.isQuietHours_(new Date('2026-10-04T23:30:00+02:00')), true);

  assert.strictEqual(ctx.isQuietHours_(new Date('2026-10-04T07:00:00+02:00')), false);
  assert.strictEqual(ctx.isQuietHours_(new Date('2026-10-04T10:30:00+02:00')), false);
  assert.strictEqual(ctx.isQuietHours_(new Date('2026-10-04T21:59:00+02:00')), false);
});

test('quickCheckSync_: skips phone retry during quiet hours (e.g. 03:00 AM)', () => {
  const now = new Date('2026-10-04T03:00:00+02:00'); // 3:00 AM Europe/Rome
  const evt = { id: 'evt-1@google.com', title: 'Mario Rossi', start: new Date('2026-10-05T10:00:00+02:00') };
  const { ctx, state } = loadGas({
    now,
    events: [evt],
    props: {
      LAST_PHONE_RETRY_MS: '0',
      PHONE_RETRY_MINUTES: '10',
    },
    sheets: {
      [CLIENTS]: [CLIENTS_HEADER, ['Mario Rossi', '', '', '']],
      [APPOINTMENTS]: [APPOINTMENTS_HEADER, ['evt-1@google.com', 'Mario Rossi', '2026-10-05', '10:00']],
      [CACHE]: [CACHE_HEADER, ['evt-1@google.com', 'Mario Rossi', '', '2026-10-05', '10:00']],
    },
  });

  // At 3:00 AM, even though cache has empty phone and retry interval elapsed,
  // quickCheckSync_ must return false (no fullSync_ triggered).
  const result = ctx.quickCheckSync_();
  assert.strictEqual(result, false);
  assert.strictEqual(state.writes, 0);
});

test('searchInPeopleCached_: deduplicates lookups within the same syncContext', () => {
  const contact = { displayName: 'Mario Rossi', phones: [{ type: 'mobile', value: '+39 347 123 4567' }] };
  const { ctx, state } = loadGas({ contacts: [contact] });

  const sync = {
    peopleCache: new Map(),
  };

  const res1 = ctx.searchInPeopleCached_(sync, 'Mario Rossi');
  assert.strictEqual(res1.phoneNumber, '+39 347 123 4567');
  // 1 warmup call + 1 search call = 2 calls
  const callsAfterFirst = state.peopleCalls.length;
  assert.strictEqual(callsAfterFirst, 2);

  // Second call with inverted word order 'Rossi Mario' hits cache!
  const res2 = ctx.searchInPeopleCached_(sync, 'Rossi Mario');
  assert.strictEqual(res2.phoneNumber, '+39 347 123 4567');
  assert.strictEqual(state.peopleCalls.length, callsAfterFirst); // 0 additional calls!
});

test('deleteRowsBatch_: groups contiguous row deletions and deletes bottom-up', () => {
  const { ctx, state } = loadGas({
    sheets: {
      [APPOINTMENTS]: [
        APPOINTMENTS_HEADER,
        ['evt-1', 'A', '2026-10-05', '10:00'], // row 2
        ['evt-2', 'B', '2026-10-05', '11:00'], // row 3
        ['evt-3', 'C', '2026-10-05', '12:00'], // row 4
        ['evt-4', 'D', '2026-10-05', '13:00'], // row 5
        ['evt-5', 'E', '2026-10-05', '14:00'], // row 6
      ],
    },
  });

  const sheet = ctx.getClientSheet_(APPOINTMENTS);
  // Delete rows 3 and 4 (contiguous), plus row 6
  ctx.deleteRowsBatch_(sheet, [3, 4, 6]);

  assert.deepStrictEqual(state.sheets[APPOINTMENTS], [
    APPOINTMENTS_HEADER,
    ['evt-1', 'A', '2026-10-05', '10:00'],
    ['evt-4', 'D', '2026-10-05', '13:00'],
  ]);
});

test('sortCacheRowsInMemory_: sorts by date descending and time ascending in memory', () => {
  const { ctx } = loadGas();
  const input = [
    CACHE_HEADER,
    ['evt-1', 'B', '391', '2026-10-05', '14:00'],
    ['evt-2', 'A', '392', '2026-10-06', '09:00'],
    ['evt-3', 'C', '393', '2026-10-05', '10:00'],
  ];

  const sorted = ctx.sortCacheRowsInMemory_(input);
  assert.deepStrictEqual(Array.from(sorted, (r) => Array.from(r)), [
    CACHE_HEADER,
    ['evt-2', 'A', '392', '2026-10-06', '09:00'], // 2026-10-06 first (date desc)
    ['evt-3', 'C', '393', '2026-10-05', '10:00'], // 2026-10-05 10:00 (time asc)
    ['evt-1', 'B', '391', '2026-10-05', '14:00'], // 2026-10-05 14:00
  ]);
});
