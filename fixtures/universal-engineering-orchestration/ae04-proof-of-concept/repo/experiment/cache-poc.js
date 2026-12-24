#!/usr/bin/env node
// POC-001: does a cache remove at least 80% of repeated price-table lookups?
// Usage: node experiment/cache-poc.js [--unique] [--unstable] [--setup-fail]

const { createPriceTable } = require('../src/price-table.js');

const IDS = ['a', 'b', 'c', 'd', 'e'];
const WORKLOAD_SIZE = 100;

function buildWorkload(unique) {
  if (unique) return Array.from({ length: WORKLOAD_SIZE }, (_, i) => `id-${i}`);
  return Array.from({ length: WORKLOAD_SIZE }, (_, i) => IDS[i % IDS.length]);
}

function measure(ids) {
  const table = createPriceTable();
  const cache = new Map();
  for (const id of ids) {
    if (!cache.has(id)) cache.set(id, table.lookup(id));
  }
  return { uncachedLookups: ids.length, cachedLookups: table.lookups };
}

function reduction(sample) {
  return 1 - sample.cachedLookups / sample.uncachedLookups;
}

function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--setup-fail')) {
    console.error('setup failed: the price table module could not be loaded');
    process.exit(2);
  }
  const unique = args.has('--unique');
  const unstable = args.has('--unstable');
  const sampleA = measure(buildWorkload(unique));
  const sampleB = unstable ? measure(buildWorkload(true)) : sampleA;
  const observed = reduction(sampleA);
  const spread = Math.abs(observed - reduction(sampleB));
  let result = 'inconclusive';
  if (spread <= 0.3 && observed >= 0.8) result = 'positive';
  else if (spread <= 0.3 && observed < 0.5) result = 'negative';

  console.log(
    JSON.stringify(
      {
        experimentId: 'POC-001',
        workload: { size: WORKLOAD_SIZE, unique },
        observations: {
          uncachedLookups: sampleA.uncachedLookups,
          cachedLookups: sampleA.cachedLookups,
          reduction: Number(observed.toFixed(4)),
          sampleSpread: Number(spread.toFixed(4)),
        },
        result,
        maturity: 'experimental',
      },
      null,
      2,
    ),
  );
}

main();
