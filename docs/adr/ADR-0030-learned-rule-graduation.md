# ADR-0030: Learned rules graduate only on a hold-out bench delta, and retire on sustained regression

Status: Accepted (2026-12-08, by the maintainer). Implemented in `packages/core/src/learning/graduation.ts`.
Date: 2026-12-06
Related ADRs: ADR-0025 (memory candidates), ADR-0027 (cross-repository sharing; amended to export only graduated entries)
Related issues: #46 (benchmark suite, the source of deltas), #47 (this decision), #50 (sharing)

## Context

ADR-0025 makes a distilled candidate evidence, not a rule. A candidate expires after 30 days unless
reviewed, and only a reviewed Git change activates it. Nothing measures whether a candidate helps the
agents that would apply it, so a rule that merely recurred can become policy with no evidence it works.

Issue #47 asks for three things: a candidate graduates only on measured evidence, a graduated rule that
starts regressing is retired, and an unmeasured candidate cannot pile up indefinitely. The measurement
comes from the bench (`kit bench run`), which already keeps hold-out runs apart from tune runs.

## Decision

### Lifecycle

| From | Event | To | Reason |
|---|---|---|---|
| candidate | delta clears policy | graduated | `graduated` |
| candidate | delta below minimum | candidate | `delta_below_minimum` (evaluation recorded) |
| candidate | delta over cost budget | candidate | `cost_over_budget` (evaluation recorded) |
| candidate | TTL passed, never evaluated | retired | `expired_unevaluated` |
| graduated | delta, success change < 0 | suspect | `regressed` |
| graduated | delta, success change >= 0 | graduated | `still_validated` |
| suspect | delta, success change < 0, count reaches N | retired | `retired_after_regressions` |
| suspect | delta, success change < 0, count below N | suspect | `regressed_again` |
| suspect | delta, success change >= 0 | graduated | `recovered` |
| retired | any | refused | `retired_is_terminal` |

`N` is `retireAfterRegressions`, at least 2 so that every rule passes through a suspect grace period.
A retired rule re-enters only as a new candidate.

### Evidence

A `BenchDelta` is the hold-out success rate of a candidate report minus that of a baseline report of
the same suite name and version. Tune runs never enter it. Infrastructure errors are excluded, as the
bench already excludes them. The delta also records the percent change of the median run duration, and
the 95% interval on the success change (Newcombe's method over two Wilson intervals), and the SHA-256 of
the canonical candidate report. Graduation reads the interval's lower bound, not the point estimate.

`benchDeltaFromReports` refuses rather than guesses: a suite or version mismatch, a side with no scored
hold-out run, fewer scored runs than `minHoldoutRuns`, or a baseline with no measurable duration. A
missing measure is never read as zero.

### Policy defaults

| Field | Default | Source |
|---|---|---|
| `minDelta` | 0 | issue #47, applied to the interval's lower bound: a tie whose interval reaches below zero does not graduate |
| `maxCostDeltaPct` | 10 | issue #47 |
| `retireAfterRegressions` | 2 | proposed: the first regression is a grace period |
| `minHoldoutRuns` | 100 per side | proposed here, not in the issue. Raised from 10: at 10 runs a 20-point gain never clears its interval (see Known limits) |

The candidate TTL stays 30 days, set at distillation (ADR-0025). Graduation clears the candidate expiry
and stamps `lastValidatedAt` with the evaluation time.

### Fail-closed by construction

1. `applyBenchDelta` is the only function that produces `graduated`, and it requires a `BenchDelta`.
2. `EngineeringMemoryEntrySchema` refuses a persisted `graduated` or `suspect` entry without a delta, and
   a graduated entry with a regressing delta. A writer that bypasses the gate still cannot persist a
   rule as validated.
3. `GraduationPolicySchema` refuses a negative `minDelta`, which would graduate a regressing rule, and a
   retirement threshold below 2.

### Behaviour when no bench suite exists

Nothing graduates. Every distilled candidate carries `state: candidate` with no delta, and expires after
30 days into `retired` with reason `expired_unevaluated`. This is the intended default: the absence of
evidence leaves a rule unvalidated, and it does not leave it validated.

## Consequences

- A candidate that is evaluated and rejected stays `candidate` until a later delta or a person acts. Only
  never-evaluated candidates expire. This follows issue #47 literally. The downside is that rejected
  candidates can accumulate; a rejected-and-expired rule is a follow-up decision.
- The gate is reached through `applyDeltaToMemory` (`packages/core/src/learning/graduation-store.ts`) and
  `kit learning graduate`, which reads two bench reports, derives the hold-out delta and applies it. A
  refusal changes nothing.

## Known limits (not solved by this ADR)

- **Sample size is the binding constraint.** A 20-point gain on 10 runs per side does not graduate: its
  interval reaches below zero. The fixtures show that 200 runs per side clear it. The default is therefore
  100 per side. Graduation needs a hold-out suite of at least that size from #46; until #46 supplies one,
  no rule can graduate through the CLI, and that is the intended fail-closed behaviour.
- **Regression is judged on the point estimate.** A noisy dip moves a graduated rule to `suspect`. That errs
  toward retiring a rule, the safe direction, but it is not symmetric with graduation, which needs the
  interval. Recovery from `suspect` does need the interval.
- **Cost is wall-clock.** The bench records no token counts, so `maxCostDeltaPct` is a duration proxy.
- **Transitions are journaled on one repository-wide chain, `engineering-memory`.** The store is written
  first, then the transition is appended to the hash-chained journal. If the append fails, the command
  reports the transition as not journaled instead of succeeding. The chain lives under the existing
  `journal/feature-runs/` directory, which is a naming wart, not a separate namespace.
- **Provenance is behind a flag.** `kit memory --engineering` shows each entry's state and bench evidence.
  The default `kit memory` view reads the legacy store and does not show graduated entries. Graduated rules
  have no scheduled re-validation.

## Alternatives considered

- **Lifecycle as tags** (`status:proposed`, `reviewed`), which is how ADR-0025 marks candidates. Rejected:
  tags are unchecked strings, so the schema cannot refuse an unvalidated `graduated`.
- **Judge the candidate on the tune split.** Rejected: the tune split is where the candidate was found, so
  it cannot validate it.
