Perform one D6 shadow-routing or authority-consolidation work package.

Target router or authority: `<PROVIDER OR MODULE>`

Requirements:

1. Inventory current consumers, state writes, stored records, and public behavior.
2. Compare existing and replacement routing on identical versioned fixtures.
3. Measure candidate recall, selection quality, prohibited selections, context size, latency, and fallback correctness.
4. Shadow decisions must not execute writes, obtain credentials, or cause external effects.
5. Explain material selection differences rather than requiring blind parity.
6. Migrate consumers before deprecating existing behavior.
7. Test historical work continuation and stored-record readability.
8. Ensure only one lifecycle writer remains.
9. Test rollback without restoring an ungoverned or competing implementation.
10. Do not retire an interface unless its consumer, stored-state, continuation, and rollback gates all pass.

Return the comparison report, migration evidence, remaining consumers, deprecated or retained behavior, and gate recommendation.
