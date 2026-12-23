function applyDiscount(amount, rate) {
  if (rate < 0 || rate > 1) throw new Error(`invalid rate: ${rate}`);
  return Math.round(amount * (1 - rate) * 100) / 100;
}

module.exports = { applyDiscount };
