const test = require('node:test');
const assert = require('node:assert/strict');
const { createPriceTable } = require('../src/price-table.js');

test('returns the price for a known id and counts the lookup', () => {
  const table = createPriceTable();
  assert.equal(table.lookup('b'), 20);
  assert.equal(table.lookups, 1);
});
