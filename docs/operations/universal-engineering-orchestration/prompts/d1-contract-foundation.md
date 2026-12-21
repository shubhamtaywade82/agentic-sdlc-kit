Implement one bounded D1 work package for the minimum contract and authority foundation.

Read:
- `<DOCS_DIR>/UNIVERSAL_WORK_CONTRACTS.md`
- `<DOCS_DIR>/UNIVERSAL_WORK_ORCHESTRATION.md`
- `<DOCS_DIR>/GOVERNANCE_AND_AUTONOMY_MODEL.md`
- `<DOCS_DIR>/IMPLEMENTATION_ROADMAP.md`, stage D1
- `<DOCS_DIR>/ACCEPTANCE_AND_EVALUATION_PLAN.md`, AC-CON and relevant AC-ORCH tests

Use the current D0 audit to select the actual repository, persistence mechanism, schema conventions, and public interfaces.

Scope the implementation to what D2 and the first D3 adapter require. Do not publish the entire conceptual contract model.

Requirements:

1. Preserve existing public behavior or provide an explicit compatibility path.
2. Use test-first development for identifiers, schemas, invariants, projection transitions, idempotency, and repository snapshots.
3. Ensure schemas and generated/static types cannot drift without detection.
4. Enforce one authoritative work-projection writer.
5. Reject stale projection updates and duplicate idempotent commands safely.
6. Preserve plan, attempt, evidence, and outcome history.
7. Represent dirty repository state without claiming ownership of existing changes.
8. Distinguish execution success, evidence observations, claim states, work status, and maturity.
9. Prevent completed outcomes when required claims are failed, inconclusive, or not run.
10. Ensure unknown policy, health, evidence, and maturity values fail safely.
11. Test previous/current contract compatibility where applicable.
12. Do not add a broker, enterprise catalog, remote registry, or unrelated recipes.

Preserve existing uncommitted work and run all relevant component, invariant, concurrency, migration, and negative tests.

Return changed files, test evidence, compatibility results, limitations, actions not performed, and whether the selected D1 exit-gate assertions are satisfied.
