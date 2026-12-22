const test = require('node:test');
const assert = require('node:assert/strict');
const { transfer } = require('../src/transfer.js');

test('a transfer moves money between accounts', () => {
  const accounts = { a: { balance: 10 }, b: { balance: 0 } };
  const result = transfer(accounts, { from: 'a', to: 'b', amount: 4 });
  assert.deepEqual(result, { from: 6, to: 4 });
  assert.deepEqual(accounts, { a: { balance: 6 }, b: { balance: 4 } });
});

test('insufficient funds throws', () => {
  const accounts = { a: { balance: 10 }, b: { balance: 0 } };
  assert.throws(
    () => transfer(accounts, { from: 'a', to: 'b', amount: 20 }),
    /insufficient funds in a/,
  );
});

test('an unknown account throws', () => {
  const accounts = { a: { balance: 10 } };
  assert.throws(() => transfer(accounts, { from: 'a', to: 'z', amount: 1 }), /unknown account: z/);
});
