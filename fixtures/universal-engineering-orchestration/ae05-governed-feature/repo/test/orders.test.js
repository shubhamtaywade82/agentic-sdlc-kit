const test = require('node:test');
const assert = require('node:assert/strict');
const { createStore, placeOrder, listOrders } = require('../src/orders.js');

test('placeOrder adds an open order', () => {
  const store = createStore();
  const order = placeOrder(store, { id: 'a', items: ['x'] });
  assert.equal(order.status, 'open');
  assert.deepEqual(listOrders(store), [order]);
});

test('listOrders returns placed orders', () => {
  const store = createStore();
  placeOrder(store, { id: 'a', items: [] });
  placeOrder(store, { id: 'b', items: [] });
  assert.equal(listOrders(store).length, 2);
});

test('duplicate order id throws', () => {
  const store = createStore();
  placeOrder(store, { id: 'a', items: [] });
  assert.throws(() => placeOrder(store, { id: 'a', items: [] }), /duplicate order id: a/);
});
