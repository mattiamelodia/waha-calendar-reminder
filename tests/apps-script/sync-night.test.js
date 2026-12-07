'use strict';

// The calendar sync rests at night and runs every 5 minutes, to save Google quota.

const test = require('node:test');
const assert = require('node:assert');
const { loadGas } = require('./harness');

const at = (hour) => loadGas({ now: new Date(2026, 9, 5, hour, 0) }).ctx;

for (const hour of [23, 3]) {
  test(`at ${hour}:00 the timed sync is skipped`, () => {
    assert.strictEqual(at(hour).syncAppointmentsFromCalendar().reason, 'quiet_hours');
  });
}

test('at night a sync asked by the operator still runs', () => {
  assert.notStrictEqual(at(3).syncAppointmentsFromCalendar(true)?.reason, 'quiet_hours');
});

test('by day the timed sync runs', () => {
  assert.notStrictEqual(at(10).syncAppointmentsFromCalendar()?.reason, 'quiet_hours');
});

test('setup creates the sync trigger every 5 minutes', () => {
  const { ctx, state } = loadGas();
  ctx.setup();
  const sync = state.triggers.find((t) => t.handler === 'syncAppointmentsFromCalendar');
  assert.strictEqual(JSON.stringify(sync.spec), '[["everyMinutes",5]]');
});
