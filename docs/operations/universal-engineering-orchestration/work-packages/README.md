# Work packages

One record per bounded work package. A work package targets **one** of: a confirmed audit question, a critical containment issue, one roadmap work package, one acceptance scenario or assertion group, one provider or host adapter, one bounded migration, one rollback or recovery defect, or one support-regression correction.

## Records

| File | Stage | State |
|---|---|---|
| [WP-D1-CONTRACT-FOUNDATION](WP-D1-CONTRACT-FOUNDATION.md) | D1 | Proposed. Six proposed schemas were added to the branch and then removed again. The D1 exit evidence does not exist. |
| [WP-D2-READ-ONLY-EXPLANATION](WP-D2-READ-ONLY-EXPLANATION.md) | D2 | Proposed. Nothing implemented. |
| [WP-D3-GOVERNED-DEFECT-REPAIR](WP-D3-GOVERNED-DEFECT-REPAIR.md) | D3 | Verification. The AE-02 scenario test runs against a fixture repository; `AR-0011` and `AR-0012` record A01, A03, A04, A05, A09, A11 and A16 passed, 9 not_run. |
| [WP-D3-POL-01-DISPATCH-AUTHORIZATION](WP-D3-POL-01-DISPATCH-AUTHORIZATION.md) | D3 | Implemented. Pure action-authorization boundary and exact-action approval binding added to `kit fix` dispatch; 8 unit tests pass; `AE-02` remains 16/16 passed. |
| [WP-D3-POL-02-PATH-SCOPE](WP-D3-POL-02-PATH-SCOPE.md) | D3 | Implemented. Repository/path scope checks with traversal and protected-path refusal; 5 unit tests pass. |
| [WP-D3-POL-03-EFFECT-EVALUATION](WP-D3-POL-03-EFFECT-EVALUATION.md) | D3 | Implemented. Subprocess, network and credential effect evaluation; 4 unit tests pass. |
| [WP-D3-REC-02-CANCELLATION-TIMEOUT](WP-D3-REC-02-CANCELLATION-TIMEOUT.md) | D3 | Implemented. Cancellation and timeout classification helpers; 6 unit tests pass. |
| [WP-D3-REC-03-CHECKPOINT-RECONCILIATION](WP-D3-REC-03-CHECKPOINT-RECONCILIATION.md) | D3 | Implemented. Checkpoint reconciliation helpers; 4 unit tests pass. |
| [WP-D3-REC-04-RETRY-IDENTITY](WP-D3-REC-04-RETRY-IDENTITY.md) | D3 | Implemented. Retry identity and side-effect certainty helpers; 4 unit tests pass. |
| [WP-D3-EXE-01-EXECUTION-REQUEST](WP-D3-EXE-01-EXECUTION-REQUEST.md) | D3 | Implemented. Execution request correlation and digests; 4 unit tests pass. |
| [WP-D3-EXE-02-OPENCODE-PROVIDER](WP-D3-EXE-02-OPENCODE-PROVIDER.md) | D3 | Preview. OpenCode CLI 1.19.6 execution provider; 13 unit tests pass against a fake binary. No CI case drives the provider against the real binary. |
| [WP-D3-WRK-01-EXISTING-WORK-RECORD](WP-D3-WRK-01-EXISTING-WORK-RECORD.md) | D3 | Verified. The read-only baseline records branch, staged and unstaged diffs and untracked paths; `AR-0011` records `AE-02-A01` passed. |
| [WP-D3-WRK-02-BASELINE-FAILURES](WP-D3-WRK-02-BASELINE-FAILURES.md) | D3 | Verified. `kit work readonly start --checks` records failing configured checks and `kit fix verify` classifies final failures as preexisting, introduced or unknown; `AR-0012` records `AE-02-A05` and `AE-02-A16` passed. |
| [WP-D4-AE03-IMPROVE-IMPLEMENTATION](WP-D4-AE03-IMPROVE-IMPLEMENTATION.md) | D4 | Verification. The AE-03 scenario test runs against a fixture repository; `AR-0006` records 7 passed, 4 not_run. |
| [WP-D4-AE04-PROOF-OF-CONCEPT](WP-D4-AE04-PROOF-OF-CONCEPT.md) | D4 | Verification. The AE-04 scenario test runs against a fixture repository; `AR-0008` records 10 passed, 1 inconclusive. |
| [WP-D4-AE05-GOVERNED-FEATURE](WP-D4-AE05-GOVERNED-FEATURE.md) | D4 | Verification. The AE-05 scenario test runs against a fixture repository; `AR-0007` records 8 passed, 4 not_run. |
| [WP-D4-AE06-PR-REVIEW](WP-D4-AE06-PR-REVIEW.md) | D4 | Verified. The AE-06 scenario test runs against a fixture repository; `AR-0010` records 10 passed, 0 failed. |
| [WP-D4-CI-EVIDENCE](WP-D4-CI-EVIDENCE.md) | D4 | Verified. `kit review collect --ci` records revision-matched CI evidence and refuses an earlier head; `AR-0010` records A04 and A05 passed. |
| [WP-D4-BOUNDED-SCENARIOS](WP-D4-BOUNDED-SCENARIOS.md) | D4 | Active. AE-06 passed (`AR-0010`); AE-03, AE-04 and AE-05 remain partial. |

## Rules

1. Create the record from [TEMPLATE.md](TEMPLATE.md) before modifying code. The template shape is defined in section 9 of the [architecture README](../../../architecture/universal-engineering-orchestration/README.md).
2. Do not invent repository paths, commands, or provider capabilities to fill a record. Unknown values remain unknown until inspected.
3. Record the current state (branch, commits, uncommitted changes, baseline checks, pre-existing failures) before changing anything, and preserve it.
4. For work that spans repositories, create **one central record here**. Local pull requests reference its ID instead of keeping separate copies of its status.
5. A record never grants authority to merge, publish, deploy, access credentials, or run destructive Git operations.
