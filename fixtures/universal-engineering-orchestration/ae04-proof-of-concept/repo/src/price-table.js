const PRICES = { a: 10, b: 20, c: 30, d: 40, e: 50 };

function createPriceTable() {
  let lookups = 0;
  return {
    lookup(id) {
      lookups += 1;
      return PRICES[id];
    },
    get lookups() {
      return lookups;
    },
  };
}

module.exports = { createPriceTable };
