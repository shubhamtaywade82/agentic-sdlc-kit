# ADR-0052 reconciliation

**Purpose:** compare the Universal Engineering Orchestration (UEO) design with the work intake that landed on `main` while the design was being written. Pull request #393 listed this comparison as "not in this PR"; this record closes that gap.

**Record date:** 2026-12-21

**Inspected source (read this session):**

- `docs/adr/ADR-0052-work-intake-and-adaptive-gate-posture.md` — blob `c4acb7c`
- `packages/contracts/src/work/index.ts` — blob `368277d`
- `packages/cli/src/commands/work.ts` — blob `af2c352`
- `packages/cli/src/commands/routing.ts` — blob `7c5fd70` — model-routing observations (roadmap Phase 7); **not** work intake, recorded here to prevent the two "routing" concerns being conflated
- `fixtures/universal-engineering-orchestration/ae01-explanation/fixture.yaml` — blob `5ebb9d7`

**Cited from inspected commits, not re-read this session:**

- `packages/cli/src/application/work/route-request.ts` and `packages/cli/src/application/work/readonly.ts` (paths from `work.ts` imports)
- `packages/core/src/work/skill-packs.ts`, `packages/core/src/work/route.test.ts` (the golden corpus)
- `docs/architecture/WORK_INTAKE_AND_ROUTING.md` on `main`
- `kit work readonly start|verify` landed via #399, commit `a0b928b`, merged into `main`; the work intake router landed via #378
- `main` heads observed: `fa1c3cc` (before #400) and `b6e0997` (after #400)

## 1. What landed on `main`

ADR-0052 defines, and `main` implements:

1. **23 `WORK_KINDS`** (`explore` … `chore`), `WORK_MATURITY` (exploratory → production), 10 `VERIFICATION_PROFILES`, and the `WorkRoute` contract in `packages/contracts/src/work/index.ts` (zod strictObject, `schemaVersion: 1`).
2. **Deterministic intake** — `routeRequest` in `packages/cli/src/application/work/route-request.ts` reads the project profile and calls core's `routeWork`; the classifier, `classifyWork` (`packages/core/src/work/classify.ts:281`), classifies a request by rules (text, pasted stack traces, PR/CI/issue URLs; questions halve write kinds), ranks several kinds, and attaches the primary kind's recipe. No model call. No signal routes to read-only `explore` at low confidence. A golden corpus (`packages/core/src/work/route.test.ts`) pins the behaviour.
3. **Starting-point adoption** — `WorkStartingPoint {isRepo, branch, dirty, activeRuns}`: the route reports the branch, uncommitted changes and unfinished Kit runs, and never resets or restarts work.
4. **Capabilities from data** — installed skill packs are read through their v3 `skill-manifest.yml` only (`pack.stacks`, `cross_pack.seam_contracts`, per-skill `work_kinds`, `pack.yields_to`); at most five skills are selected; a component that is not linked is listed as unavailable and named as a limitation, never guessed. Capability refs are `{id, source: skill-pack|kit|ecosystem, kind: skill|command|tool|workflow, reason, available}`.
5. **Front doors** — `kit work route <request…> [--json] [--attach <file>]`, the `kit_work_route` MCP tool, and `kit work route --hook` (Claude Code `UserPromptSubmit`, wired by the `session-brief` plugin). The hook fails open.
6. **A route is advice** — it authorizes nothing and starts no run. Only `feature` and `fix` name the governed run they fit (`governedRun` is otherwise `null`). Hard controls stay: secret-guard, sdlc-guard approvals, control-plane write governance, POL-06 evidence for commit/push/PR/release.
7. **Adaptive gate posture** — `tddWriteVerdict(phase, {strictness, governedRunActive})` returns allow/advise/deny; outside a cycle it advises instead of denying. The stop gate records the session's starting tree (`kit stop-gate --session-start`) and only a **newly failing** category blocks; `stopGate.preexisting: block` restores the old behaviour.
8. **Project strictness** — `strictness: advisory|enforced|lockdown` in `.ai-kit/project.yml`; an invalid profile fails the route, and a missing key means `advisory`. Under the owner's decision Q2 (2026-12-21, `CODE_BASELINE.md` §6) that repository source and missing-key default are a defect, UEO-G1 (proposed).
9. **Read-only evidence** — `kit work readonly start` records a content fingerprint of the working tree; `kit work readonly verify [--explanation <file>]` names every file added, removed or changed, and with `--explanation` checks that each `path:line` citation exists (#399, commit `a0b928b`).

## 2. Mapping: UEO design concept → landed equivalent

| UEO concept | Landed ADR-0052 equivalent | Assessment |
|---|---|---|
| `WorkIntentAssessment` (ranked hypotheses, roles, composition) | `WorkRoute.kinds`: ranked `WorkKindScore {kind, confidence 0–1, signals}` | **Partial.** Ranking and confidence exist; hypothesis roles, revision and multi-intent composition do not. The `explore`-at-low-confidence default is the same safe default the design requires |
| Intent taxonomy (15 families, 26 activity classes) | 23 `WORK_KINDS` | **Overlap, not conflict.** `WORK_KINDS` is the deterministic floor; the UEO families must be published as a mapping onto the kinds, not as a competing vocabulary |
| `WorkRequest` (scope, constraints, continuation) | `routeRequest({text, attachments})`; `--attach` capped at 20 000 chars | **Partial.** Free-text intake and attachments exist; no structured scope/constraint/continuation contract |
| `RepositorySnapshot` / starting point | `WorkStartingPoint` + the `readonly start` working-tree fingerprint | **Partial.** State observation exists; no snapshot identity in a contract, no per-file fingerprint surface |
| `CapabilityDescriptor` / `CapabilityResolution` | `CapabilityRef` + v3 manifest fields; ≤5 skills; unavailable components named as limitations | **Partial.** Manifest-driven deterministic selection exists; no trust, health, permission or evidence declarations, no resolution record, no dispatch revalidation |
| `WorkPlan` / recipes | `route.recipe` (ordered advisory steps for the primary kind) | **Partial.** Advisory strings; no task graph, claims or budgets |
| Verification profiles (claim-based verification) | 10 `VERIFICATION_PROFILES` (`evidence-citations` … `ci-green`) | **Aligned.** The profile concept exists and matches the design's claim-based verification |
| `EvidenceEnvelope` | `kit work readonly verify` `VerifyReport`; `evidence-citations`; POL-06 evidence for commit/push/PR/release | **Partial.** One evidence producer is live; no general envelope contract |
| `WorkOutcome` / `ClaimAssessment` | — | **Gap.** Nothing landed; completion is evaluated only inside governed runs |
| `ExecutionRequest` / `ExecutionResult` | — | **Gap.** Nexum's route binding is an ADR-0052 follow-up (after nexum PR #130) |
| Adaptive discipline (no indiscriminate TDD) | `tddWriteVerdict` allow/advise/deny; stop-gate session baseline | **Landed** for advise-outside-a-cycle, with `lockdown` preserved. Its strictness source is defective under decision Q2: the route reads it from the repository or defaults to `advisory` (UEO-G1), and the Mods gate from `.agentic-mods/tdd.json` with the same fallback (UEO-G2) |
| Non-downgradable governance | `posture.hardDenies`; secret-guard; sdlc-guard; POL-06 | **Landed and unchanged.** Confirms the design's single-authority requirement |
| No-mode-selection front door | `kit work route`, `kit_work_route` (MCP), `--hook` | **Landed** in advice form; `WorkflowMode` is unchanged and explicit selection still works — the additive compatibility the design requires |
| Work identity / projection | — | **Gap.** Governed runs exist for `feature`/`fix` only; shared work identity is register item KIT-023 |

## 3. The six removed schemas, compared

`WP-D1-CONTRACT-FOUNDATION.md` asks whether the six schemas removed from this branch are needed. Compared with the landed work contracts:

| Removed schema | Comparison result |
|---|---|
| `WorkId` | Nothing on `main` needs it; it duplicates the open shared-work-identity register item (KIT-023). Decide KIT-023 first; do not reintroduce as-is |
| `WorkRequest` | The deterministic route already takes free text and attachments; a structured request contract is only needed once persistent work identity exists. **Defer to D1** |
| `WorkProjection` | No writer exists on `main`, so the single-writer invariant cannot even be tested. **Defer until D1 implements a real projection** |
| `EvidenceRecord` | `kit work readonly verify` already emits a `VerifyReport`; a general evidence contract must start from that shape. **Rework, do not restore** |
| `OutcomeStatus` | No outcome evaluation exists on `main`. **Defer** |
| `UeoRepositorySnapshot` | `WorkStartingPoint` plus the readonly fingerprint cover the observable fields, and the dashboard contracts already own the `RepositorySnapshot` name. **Drop** |

None of the six should return unchanged. Any that return need the ADR and the separate pull request that `CONTRIBUTING.md` requires, with tests written first.

## 4. Corrections this record makes to the architecture documents

1. The 13 documents present intent routing, capability selection, recipes and adaptive gates as **proposed**. A deterministic implementation of exactly these four now exists on `main` (ADR-0052, #378, #399). The documents' evidence boundaries resolve for these subjects: `kit work route` is inspected code, not a proposal.
2. The design's "no workflow mode selection" is realised additively — `WorkflowMode` unchanged, the route is advice, explicit selection still works — matching the design's own compatibility requirement.
3. The design's "existing work adopted, never reset" is implemented by `WorkStartingPoint` and the never-reset rules.
4. The design's "no indiscriminate TDD" and "baseline failures distinguished from new failures" are implemented by `tddWriteVerdict` and the stop-gate session baseline.
5. The genuinely unimplemented parts of the design are now precisely: work identity and projection, execution requests and results, evidence envelopes beyond `readonly`, capability trust/health/permission declarations, memory recall (ADR-0052 follow-up: after MEM-018/MEM-019), and cross-repository coordination.
6. The intent taxonomy document should be read as a **mapping onto `WORK_KINDS`**, with the richer multi-intent assessment as a layered extension of `WorkRoute`.

`docs/architecture/universal-engineering-orchestration/CODE_BASELINE.md` is the authority for current-state statements about this design set; this record reconciles ADR-0052 with it and defers to it where they differ.

## 5. Convergences

ADR-0052's own follow-ups and the UEO roadmap name the same work: Nexum deriving its Kit binding from the route (D3), memory recall joining the route once MEM-018/MEM-019 close (D4), POL-06 accepting baseline evidence, and routing quality joining the evaluation programme (E-01). The two designs were written independently and agree on the boundary: **advice routes; governed effects; evidence for claims.**

## 6. What this record does not establish

- No acceptance scenario was executed by this record; the AE-01 harness added in the same session has not been run.
- No support declaration changes; nothing in this programme is advertised beyond **Designed**.
- The architecture documents themselves have not been rewritten; this record carries the corrected current-state statements.
- `packages/core/src/work/route.test.ts` and `docs/architecture/WORK_INTAKE_AND_ROUTING.md` were cited but not read this session; they are the next files to consult before any D1 contract work.
