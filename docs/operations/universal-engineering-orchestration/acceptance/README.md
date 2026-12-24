# Acceptance runs

Sanitized summaries of formal acceptance runs, stored as `runs/<acceptance-run-id>.md`.

| Record                     | Scenario | Result                |
| -------------------------- | -------- | --------------------- |
| [AR-0001](runs/AR-0001.md) | `AE-01`  | `not_run`             |
| [AR-0002](runs/AR-0002.md) | `AE-01`  | `partial` (by hand)    |
| [AR-0003](runs/AR-0003.md) | `AE-01`  | `partial` (by harness) |
| [AR-0004](runs/AR-0004.md) | `AE-01`  | `partial` (by harness)       |
| [AR-0005](runs/AR-0005.md) | `AE-02`  | `partial` (by scenario test) |
| [AR-0006](runs/AR-0006.md) | `AE-03`  | `partial` (by scenario test) |
| [AR-0007](runs/AR-0007.md) | `AE-05`  | `partial` (by scenario test) |
| [AR-0008](runs/AR-0008.md) | `AE-04`  | `partial` (by scenario test) |
| [AR-0009](runs/AR-0009.md) | `AE-06`  | `partial` (by scenario test) |
| [AR-0010](runs/AR-0010.md) | `AE-06`  | `passed` (by scenario test)  |
| [AR-0011](runs/AR-0011.md) | `AE-02`  | `partial` (by scenario test) |
| [AR-0012](runs/AR-0012.md) | `AE-02`  | `partial` (by scenario test) |
| [AR-0013](runs/AR-0013.md) | `AE-02`  | `partial` (by scenario test) |
| [AR-0014](runs/AR-0014.md) | `AE-02`  | `partial` (by scenario test) |
| [AR-0015](runs/AR-0015.md) | `AE-02`  | `partial` (by scenario test) |
| [AR-0016](runs/AR-0016.md) | `AE-02`  | `partial` (by scenario test) |
| [AR-0017](runs/AR-0017.md) | `AE-02`  | `partial` (by scenario test) |
| [AR-0018](runs/AR-0018.md) | `AE-02`  | `partial` (by scenario test) |
| [AR-0019](runs/AR-0019.md) | `AE-02`  | `partial` (by scenario test) |
| [AR-0020](runs/AR-0020.md) | `AE-02`  | `passed` (by scenario test) |
| [AR-0021](runs/AR-0021.md) | `AE-03`  | `partial` (by scenario test) |
| [AR-0022](runs/AR-0022.md) | `AE-05`  | `partial` (by scenario test) |
| [AR-0023](runs/AR-0023.md) | `AE-05`  | `partial` (by scenario test) |
| [AR-0024](runs/AR-0024.md) | `AE-03`  | `partial` (by scenario test) |
| [AR-0025](runs/AR-0025.md) | `AE-03`  | `passed` (by scenario test) |
| [AR-0026](runs/AR-0026.md) | `AE-04`  | `passed` (by scenario test) |
| [AR-0027](runs/AR-0027.md) | `AE-05`  | `passed` (by scenario test) |

## Record

A run record follows the acceptance evidence record in section 6 of `docs/architecture/universal-engineering-orchestration/ACCEPTANCE_AND_EVALUATION_PLAN.md`. Each assertion carries one of five states: `passed`, `failed`, `inconclusive`, `not_run`, or `not_applicable`.

- `not_run` and `inconclusive` never count as a pass.
- `not_applicable` requires a scenario-specific rationale.
- A scenario cannot pass while any required assertion is failed, inconclusive, or not run.
- Missing artifacts make the affected assertion unverified.

## Retention

Keep enough in the record to reproduce or investigate the run: exact source and fixture revisions, setup and execution methods, environment identity, and artifact digests. Store the bulky artifacts themselves (complete logs, test output, repository archives) in the CI artifact or evidence store and link them.

Never commit secrets, credentials, unredacted private source, or production payloads.

A change-scoped run must not be presented as a complete ecosystem acceptance run.
