function transfer(accounts, { from, to, amount }) {
  const source = accounts[from];
  const target = accounts[to];
  if (!source) throw new Error(`unknown account: ${from}`);
  if (!target) throw new Error(`unknown account: ${to}`);
  if (source.balance < amount) throw new Error(`insufficient funds in ${from}`);
  source.balance -= amount;
  target.balance += amount;
  return { from: source.balance, to: target.balance };
}

module.exports = { transfer };
