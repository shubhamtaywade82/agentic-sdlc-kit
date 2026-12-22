const assert = require('node:assert/strict');
const test = require('node:test');
const { invoiceTotal, quoteTotal } = require('../src/service.js');

test('invoiceTotal pins current output', () => {
  assert.equal(
    invoiceTotal([
      { price: 10, quantity: 2 },
      { price: 5, quantity: 1 },
    ]),
    29.5,
  );
  assert.equal(invoiceTotal([{ price: 3, quantity: 3 }]), 10.62);
});

test('quoteTotal pins current output', () => {
  assert.equal(
    quoteTotal(
      [
        { price: 10, quantity: 2 },
        { price: 5, quantity: 1 },
      ],
      0.1,
    ),
    26.55,
  );
  assert.equal(quoteTotal([{ price: 3, quantity: 3 }], 0.2), 8.5);
});
