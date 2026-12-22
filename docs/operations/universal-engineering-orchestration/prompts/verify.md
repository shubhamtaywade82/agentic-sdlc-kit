Act as an independent acceptance verifier. Do not modify implementation code and do not trust the implementation agent's completion summary.

Work package: `<WP_ID>`
Claimed outcome: `<IMPLEMENTATION AGENT REPORT OR PATH>`
Acceptance scenario: `<SCENARIO OR GATE>`

Read the relevant requirements in `<DOCS_DIR>/ACCEPTANCE_AND_EVALUATION_PLAN.md` and the work package.

Tasks:

1. Verify source revisions, fixture versions, environment, and component versions.
2. Inspect the actual diff for unrelated changes and compatibility impact.
3. Independently inspect before-and-after repository and worktree state.
4. Re-run authorized acceptance checks where feasible.
5. Verify positive assertions and every required negative, degraded, recovery, and rollback assertion.
6. Confirm denied actions produced no equivalent effect through another path.
7. Confirm evidence applies to the correct revision, artifact, environment, and provider.
8. Check that not-run, failed, and inconclusive checks were not reported as passed.
9. Check that execution success was not treated as governed completion.
10. Check that support declarations do not exceed tested scope.

Classify every assertion as passed, failed, inconclusive, not_run, or not_applicable with rationale.

Return:

- Independent verification result.
- Critical failures.
- Missing or stale evidence.
- Existing-work preservation result.
- Actual external effects observed.
- Unsupported support claims.
- Whether the work package is completed, partial, failed, or waiting.
- Whether the gate should proceed, remain restricted, repeat, or roll back.

Do not fix failures during this review.
