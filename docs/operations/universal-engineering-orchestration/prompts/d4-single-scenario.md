Implement exactly one D4 scenario:

Scenario: <AE-03, AE-04, AE-05, or AE-06>
Fixture: `<FIXTURE>`

Read the corresponding recipe and acceptance scenario in the architecture documents. Implement only that scenario and its required adapters.

Scenario-specific requirements:

AE-03 — Existing implementation improvement:
- Support assessment-only behavior without modification.
- Preserve the explicit public API.
- Establish a proportionate baseline.
- Reuse valid characterization tests.
- Do not require an artificial newly failing feature test.
- Exclude unrelated cleanup.
- Evaluate structural improvement, behavior preservation, and compatibility separately.

AE-04 — Proof of concept:
- Define hypothesis, bounded scope, and success/failure/stop criteria.
- Enforce source, network, credential, and resource limits.
- Test positive, hypothesis-disproving, inconclusive, and failed-setup variants.
- Permit a valid negative experiment to complete at experimental maturity.
- Do not imply production readiness or perform production promotion.

AE-05 — Existing feature-workflow adapter:
- Preserve explicit legacy entry points.
- Maintain one lifecycle writer.
- Correlate legacy and universal work identities.
- Distinguish new features from existing-feature expansion.
- Do not translate legacy success directly into verified completion.
- Keep PR creation, merge, release, and deployment separate.
- Verify safe rollback to explicit legacy usage.

AE-06 — Pull-request review:
- Bind findings to the exact base and head revisions.
- Reject stale CI as current evidence.
- Preserve review-only constraints.
- Scope any “no findings” statement.
- Do not repair, comment externally, approve, merge, or close automatically.
- Test conditional “review and fix confirmed issues” separately if included.

Run all required positive, negative, degraded, compatibility, and rollback cases.

Do not change unrelated support declarations.
