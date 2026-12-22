# ADR-0054: Measured routing refines the policy default and never overrides an explicit model

Status: proposed (2026-12-21)
Related ADRs: ADR-0030 (a missing measure is never read as zero; evidence decides, not a guess). Issue #48 (empirical routing). Contract: `docs/contracts/CONTRACTS.md` §11.

## Context

`model-router` selects a model and an effort per request from static rules. Nothing measures whether a
model and effort tier succeeds for a task type, so the rules cannot improve with use. Issue #48 asks for
routing that learns from recorded runs. It must keep two guarantees the static router already has: routing
is suggest-only by default, and an explicit user model choice is always preserved.

Bench runs already report their own usage. Those reports are the only new data source. This ADR decides how
the table is built, when measured evidence may change a model, and where the data may go.

## Decision

1. **Suggest-only is the default.** `chooseModel` in `suggest-only` mode keeps the policy default and reports
   what the table would choose. Only `measured` may change the model, and `measured` is an explicit opt-in.
2. **An explicit model always wins.** A requested model is returned unchanged, with no suggestion. Measured
   evidence never overrides it.
3. **A cell needs evidence to count.** A cell with fewer than `minSamples` observations (default 30) never
   drives a choice. It appears in the table and nowhere else.
4. **Cells are ranked by the lower bound of the Wilson 95% interval on success.** A cheaper model cannot win
   on a noisy high point estimate. A lucky small sample is held back by its interval.
5. **The cost ceiling is a filter, so a costlier model is downgraded.** A candidate whose median cost exceeds
   `costCeilingUnits` is not eligible. A policy default that exceeds the ceiling, with evidence, is replaced by
   the best model within it. If no model with evidence fits, no model is named (`null`), and the caller decides.
6. **No downgrade on hope.** In `measured` mode the policy default keeps its place unless the table holds
   evidence for it to compare against. A cheaper model without a comparison is not chosen because it is cheaper.
7. **The data stays on the machine.** Observations are appended to `state/routing/observations.jsonl` under the
   Kit state root, which is gitignored. The schema is strict and refuses free text, so no prompt, model reply or
   source excerpt can be stored. Nothing is sent to a service.
8. **A missing measure is not a zero (ADR-0030).** An infrastructure error or truncated stdout is not recorded,
   because it says nothing about the model. An agent failure is recorded as `failed`.

## Consequences

- The decision is a pure function (`aggregateObservations`, `chooseModel`). Its tests run offline with fixtures
  and need no host.
- **`model-router` does not read the table yet.** Its hook reads only its own policy state. It has no file-read
  API that the plugin rules allow, and nothing delivers the table to it. Measured mode in `model-router` is
  blocked until that delivery mechanism is chosen. Until then, the table is read through `kit routing table`,
  which changes nothing.
- The `suggestOnly` flag in the `model-router` policy stays `true`. This ADR does not change it.
- Issue #48 names the record `RoutingOutcome`. The code name is `MeasuredRoutingObservation`. The contract
  document covers both names.

## Verification

- `packages/core/src/measured-routing/table.test.ts`: explicit precedence, the suggest-only default, measured mode
  changing a model only with evidence, the small-sample rule, the cost-ceiling downgrade, and the no-evidence refusal.
- `packages/core/src/measured-routing/telemetry.test.ts`: refused, truncated and missing telemetry yield no observation.
- `packages/cli/src/commands/routing.test.ts`: free text is refused and records nothing; `table` marks sparse and
  eligible cells and is read-only.
- `packages/testing/src/validators/contracts.test.ts`: the round trip, and refusal of a record that carries a prompt.
