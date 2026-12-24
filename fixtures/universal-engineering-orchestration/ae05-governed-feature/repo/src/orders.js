function createStore() {
  return { orders: [] };
}

function placeOrder(store, { id, items }) {
  if (store.orders.some((order) => order.id === id)) {
    throw new Error(`duplicate order id: ${id}`);
  }
  const order = { id, items, status: 'open' };
  store.orders.push(order);
  return order;
}

function listOrders(store) {
  return store.orders;
}

module.exports = { createStore, placeOrder, listOrders };
