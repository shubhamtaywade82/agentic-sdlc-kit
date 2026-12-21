Perform a D8 change-triggered regression evaluation.

Changed component or contract: `<TARGET>`

Tasks:

1. Identify all affected activities, hosts, providers, contracts, and support declarations.
2. Select the required contract, invariant, scenario, policy, recovery, compatibility, and rollback tests.
3. Run the relevant authorized test suites and record exact revisions and environments.
4. Do not represent a change-scoped run as a complete ecosystem acceptance run.
5. If a required scenario regresses, preserve the evidence and identify the smallest affected support scope.
6. Restrict only the affected route, provider, host, recipe, or support declaration where practical.
7. Preserve active work and artifacts.
8. Do not fall back to an ungoverned implementation.
9. Add or update a regression fixture.
10. Restore support only after the complete relevant gate passes again.

Return passed, failed, inconclusive, and not-run results separately, plus any required support restrictions.
