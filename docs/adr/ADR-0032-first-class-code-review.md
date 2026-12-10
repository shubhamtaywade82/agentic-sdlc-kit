# ADR-0032: First-Class Evidence-Gated Code Review

Status: accepted (2026-12-10)

## Context

Prior to this decision, `workflows/review/workflow.yaml` was declarative only, `WorkflowModeSchema` omitted `review`, and `kit improve review` only dispatched remote advisory PR reviews. Agents reviewing changes locally or inside feature runs lacked a deterministic-first, revision-pinned, journaled workflow.

## Decision

1. **First-class workflow mode and state machine (`start -> collect -> analyze -> resolve -> verify -> completed`):**
   - `kit review <id>` and `kit next --json` drive review runs through the same host-driven protocol (`ADR-0021`) and hash-chained journal (`review.started`, `review.collected`, `review.analyzed`, `review.resolved`, `review.finalized`).
   - Run state lives at `.ai-kit/state/review-runs/<id>.json`; reports are written to `.ai-kit/reports/reviews/<id>.json` and `.md`.
2. **Two-axis assessment and strict finding schema (`ReviewFindingSchema`):**
   - Preserve separate `standards` and `specification` assessments so clean style never hides missed requirements and spec fidelity never hides broken security/authorization.
   - Align severity (`P0`, `P1`, `P2`, `P3`, `Nit`), adjudication (`confirmed`, `hypothesis`, `rejected`), and disposition (`open`, `fixed`, `waived`) with `ruby-agent-skills`'s `ai-code-review` and `change-review` contracts.
3. **Deterministic-first collection with provenance (`ADR-ECO-008`):**
   - Deterministic scanners (`rubocop`, `brakeman`, `bundler-audit`, `reek`, `eslint`, etc.), structural diff checks (`dependency_lock_sync`, `migration_integrity`, `test_presence`), and constitution rules execute before AI reasoning.
   - When `codeIntelligence` is configured, `collect` captures `CodeIntelProvenance` (`schemaVersion`, `revision`, `truncated`, `unverifiedNotes`) and keeps inferred call edges separate from confirmed defects.
4. **Fail-closed verification and human-gated waivers:**
   - `kit review <id> verify` refuses to pass if any `confirmed` finding at `profile.review.blockOn` severities (`['P0', 'P1']` default) remains `open`, or if `HEAD` changed since `start` (`REVISION_MISMATCH`).
   - Waiving a finding requires `waiverReason` (>= 5 chars) and records `waivedBy`.
5. **Opt-in feature completion gate (`profile.review.required`):**
   - `.ai-kit/project.yml` adds an optional `review:` section (`required: false` by default). When `required: true`, `finalizeFeatureRun` requires a passed `review.finalized` journal event before completing.
6. **Kit vs. `agentic-mods` boundary (`ADR-ECO-003`):**
   - `agentic-sdlc-kit` owns portable review state, contracts, deterministic scanners, CLI, and `kit_review_*` MCP tools; `agentic-mods` consumes them for Claude Code UI/hooks.

## Consequences

- Agents and CI share one machine-readable `ReviewFinding` / `ReviewReport` contract.
- Unproven claims (`hypothesis`) and `codeIntelProvenance.unverifiedNotes` stay visible in reports without inflating false positives or silently passing.
