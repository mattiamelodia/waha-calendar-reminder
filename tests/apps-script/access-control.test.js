'use strict';

// google.script.run can call, from ANY page of the web app, every global function whose name
// does not end in "_". These tests pin that surface and the checks on it.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadGas } = require('./harness');

const GAS = path.join(__dirname, '../../apps-script');
const ANON = { userEmail: '' };
const SECRETS = { WEBHOOK_SECRET: 'waha-key', ADMIN_SECRET: 'admin-key', WEBHOOK_URL: 'https://waha.example.com' };

const WEB = ['adminCall', 'doGet', 'doPost', 'submitClientConfirmation'];
// Triggers and editor tools: Google needs them public, so each one checks the caller.
const OWNER_ONLY = [
  'checkTomorrowNumbers', 'checkWahaSessions', 'cleanupSentStatusProperties', 'diagnoseClientDefault',
  'removeUnregisteredAppointmentsYesterday', 'sendAutomaticReminders', 'setup', 'setupAlertTriggers',
  'syncAppointmentsFromCalendar', 'testGotify', 'testWahaSend',
];

function publicFunctions(ctx) {
  return Object.keys(ctx).filter((k) => typeof ctx[k] === 'function' && k !== 'Date' && !k.endsWith('_')).sort();
}

test('only the expected functions are reachable from the browser', () => {
  const { ctx } = loadGas();
  assert.deepStrictEqual(publicFunctions(ctx), [...WEB, ...OWNER_ONLY].sort());
});

for (const name of OWNER_ONLY) {
  test(`${name}: refused to an anonymous visitor, with no side effects`, () => {
    const { ctx, state } = loadGas({ ...ANON, props: SECRETS });
    const before = JSON.stringify(state.props);
    // `true` is what a forged call would use to force a sync.
    assert.throws(() => ctx[name](true), /Accesso negato/);
    assert.strictEqual(state.fetches.length, 0);
    assert.strictEqual(state.writes, 0);
    assert.strictEqual(JSON.stringify(state.props), before);
    assert.strictEqual(state.triggers.length, 0);
  });
}

test('a time trigger is accepted by its trigger id even without a user e-mail', () => {
  const { ctx } = loadGas({ ...ANON, triggers: [{ handler: 'checkTomorrowNumbers', id: 'trigger-1' }], sheets: { CACHED_APPOINTMENTS_SHEET_NAME: [['h']] } });
  assert.doesNotThrow(() => ctx.checkTomorrowNumbers({ triggerUid: 'trigger-1' }));
  assert.throws(() => ctx.checkTomorrowNumbers({ triggerUid: 'guess' }), /Accesso negato/);
});

test('adminCall: refuses anonymous callers without the admin key', () => {
  const { ctx } = loadGas({ ...ANON, props: SECRETS });
  for (const key of ['', null, undefined, 'wrong']) {
    assert.throws(() => ctx.adminCall(key, 'getSalonSettings', []), /Accesso negato/);
  }
});

test('adminCall: an empty ADMIN_SECRET does not open the door', () => {
  const { ctx } = loadGas({ ...ANON, props: { ADMIN_SECRET: '' } });
  assert.throws(() => ctx.adminCall('', 'getSalonSettings', []), /Accesso negato/);
});

test('adminCall: works for the owner and for the admin key', () => {
  assert.strictEqual(loadGas().ctx.adminCall('', 'getSalonSettings', []).wahaSession, 'default');
  const anon = loadGas({ ...ANON, props: SECRETS });
  assert.strictEqual(anon.ctx.adminCall('admin-key', 'getSalonSettings', []).wahaSession, 'default');
});

test('adminCall: only exposes the dashboard operations', () => {
  const { ctx } = loadGas();
  for (const name of ['getConfig_', 'setup', 'toString', 'constructor', '__proto__']) {
    assert.throws(() => ctx.adminCall('', name, []), /Operazione non consentita/);
  }
});

test('dashboard: every server call goes through adminCall with a known operation', () => {
  const html = fs.readFileSync(path.join(GAS, 'JavaScript.html'), 'utf8');
  const runs = html.split('google.script.run').length - 1;
  const names = [...html.matchAll(/\.adminCall\((?:adminKey\(\)|key), "(\w+)"/g)].map((m) => m[1]);
  assert.strictEqual(names.length, runs);
  const { ctx } = loadGas({ sheets: { ALL_CLIENTS_SHEET_NAME: [['h']] } });
  for (const name of names) {
    assert.ok(Object.keys(ctx.adminOperations_()).includes(name), name);
  }
});

test('manifest: clients can open the confirmation link without a Google account', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(GAS, 'appsscript.json'), 'utf8'));
  assert.strictEqual(manifest.webapp.access, 'ANYONE_ANONYMOUS');
});
