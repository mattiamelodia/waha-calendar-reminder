'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { loadGas } = require('./harness');

test('normalizeName_: accents, case, punctuation and spaces', () => {
  const { ctx } = loadGas();
  assert.strictEqual(ctx.normalizeName_('José  Rossi'), 'jose rossi');
  assert.strictEqual(ctx.normalizeName_('  D\'Angelo,  M. Rossi '), 'dangelo m rossi');
  assert.strictEqual(ctx.normalizeName_('D’Angelo'), 'dangelo');
  assert.strictEqual(ctx.normalizeName_('Niccolò\tBianchi'), 'niccolo bianchi');
});

test('normalizeName_: non-string or empty -> empty string', () => {
  const { ctx } = loadGas();
  for (const v of [null, undefined, 42, {}, '', '   ', '. , \'']) {
    assert.strictEqual(ctx.normalizeName_(v), '');
  }
});

test('namesMatch_: equal after normalization', () => {
  const { ctx } = loadGas();
  assert.strictEqual(ctx.namesMatch_('Jose Rossi', 'José ROSSI'), true);
  assert.strictEqual(ctx.namesMatch_('M. Rossi', 'M Rossi'), true);
});

test('namesMatch_: same words in a different order', () => {
  const { ctx } = loadGas();
  assert.strictEqual(ctx.namesMatch_('Rossi Mario', 'Mario Rossi'), true);
  assert.strictEqual(ctx.namesMatch_('Anna Maria Verdi', 'Verdi Anna Maria'), true);
});

test('namesMatch_: different people never match', () => {
  const { ctx } = loadGas();
  assert.strictEqual(ctx.namesMatch_('Mario Rossi', 'Mario Rosso'), false);
  assert.strictEqual(ctx.namesMatch_('Mario Rossi', 'Mario'), false);
  assert.strictEqual(ctx.namesMatch_('Mario Rossi', 'Mario Rossi Rossi'), false);
  assert.strictEqual(ctx.namesMatch_('Mario Mario Rossi', 'Mario Rossi Rossi'), false);
});

test('namesMatch_: empty or non-string never matches', () => {
  const { ctx } = loadGas();
  assert.strictEqual(ctx.namesMatch_('', ''), false);
  assert.strictEqual(ctx.namesMatch_(null, null), false);
  assert.strictEqual(ctx.namesMatch_('Mario Rossi', ''), false);
  assert.strictEqual(ctx.namesMatch_(undefined, 'Mario Rossi'), false);
});
