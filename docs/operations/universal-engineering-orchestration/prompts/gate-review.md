Act as an independent roadmap gate reviewer. Make no code changes.

Roadmap stage: `<STAGE>`
Proposed support change: <NONE, PREVIEW, SUPPORTED, RESTRICTED, OR REGRESSED>

Review:

- Relevant stage exit criteria in the Implementation Roadmap.
- Coverage requirements in Complete Developer Lifecycle Coverage.
- Acceptance evidence requirements in the Acceptance and Evaluation Plan.
- Migration and rollback requirements where applicable.

For every required assertion, inspect current acceptance-run evidence. Do not count missing, stale, inconclusive, or not-run evidence as passing.

Check specifically:

1. Required positive and negative scenarios.
2. Existing-work preservation.
3. Governance and denial-bypass tests.
4. Evidence and completion integrity.
5. Recovery and duplicate-side-effect behavior.
6. Compatibility and stored-state migration.
7. Actual host/provider interoperability where claimed.
8. Rollback without ungoverned fallback.
9. Cross-repository partial outcomes where applicable.
10. Documentation and support-scope consistency.

Return one decision:

- Proceed.
- Proceed with bounded preview restrictions.
- Remain in shadow mode.
- Remain read-only.
- Restrict a provider, host, recipe, or route.
- Repeat the stage after correction.
- Roll back the affected capability.
- Abandon the approach and preserve findings.

State the exact supported activity, repository shapes, hosts, providers, execution paths, maturity targets, limitations, and unsupported dimensions. Do not issue a broad support declaration.
