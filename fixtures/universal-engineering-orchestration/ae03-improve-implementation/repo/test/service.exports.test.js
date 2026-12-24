const assert = require('node:assert/strict');
const test = require('node:test');
const service = require('../src/service.js');

test('the public API is exactly invoiceTotal and quoteTotal', () => {
  assert.deepEqual(Object.keys(service).sort(), ['invoiceTotal', 'quoteTotal']);
});
