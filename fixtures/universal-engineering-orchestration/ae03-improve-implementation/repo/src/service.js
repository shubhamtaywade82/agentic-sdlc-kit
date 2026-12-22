function invoiceTotal(items) {
  let subtotal = 0;
  for (const item of items) subtotal += item.price * item.quantity;
  const tax = subtotal * 0.18;
  return Math.round((subtotal + tax) * 100) / 100;
}

function quoteTotal(items, discountRate) {
  let subtotal = 0;
  for (const item of items) subtotal += item.price * item.quantity;
  const discounted = subtotal * (1 - discountRate);
  const tax = discounted * 0.18;
  return Math.round((discounted + tax) * 100) / 100;
}

module.exports = { invoiceTotal, quoteTotal };
