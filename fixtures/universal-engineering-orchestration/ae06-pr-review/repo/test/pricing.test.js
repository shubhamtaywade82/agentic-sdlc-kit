const test = require('node:test');
const assert = require('node:assert/strict');
const { applyDiscount } = require('../src/pricing.js');

test('applies a valid discount', () => {
  assert.equal(applyDiscount(100, 0.1), 90);
});

test('rejects a rate outside 0..1', () => {
  assert.throws(() => applyDiscount(100, 2), /invalid rate/);
});
