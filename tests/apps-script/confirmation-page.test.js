'use strict';

// Runs the script of the client confirmation page against a minimal DOM.

const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { loadGas } = require('./harness');

function openPage() {
  const { ctx } = loadGas();
  const html = ctx.renderConfirmationHtml_('abc', { status: 'pending', firstName: 'Anna', date: '05/10/2026', time: '11:00' }).getContent();
  const ids = new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]));
  const elements = {};
  const el = (id) => (ids.has(id) ? (elements[id] ||= { style: {}, innerHTML: '', textContent: '', disabled: false }) : null);
  const run = {
    withSuccessHandler: () => run,
    withFailureHandler: (fn) => { run.fail = fn; return run; },
    submitClientConfirmation: () => {},
  };
  const page = vm.createContext({ document: { getElementById: el, addEventListener() {} }, google: { script: { run } } });
  vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(html)[1], page);
  return { page, run, el };
}

test('failed submit: the client sees the error and can try again', () => {
  const { page, run, el } = openPage();
  page.submitChoice('confirm');
  run.fail(new Error('network'));
  assert.strictEqual(el('view-result').style.display, 'block');
  assert.match(el('view-result').innerHTML, /errore di connessione/);
  assert.notStrictEqual(el('view-pending').style.display, 'none');
  assert.strictEqual(el('btn-confirm').disabled, false);
  assert.doesNotMatch(el('btn-confirm').innerHTML, /spinner/);
  assert.match(el('btn-confirm').innerHTML, /Confermo/);
});
