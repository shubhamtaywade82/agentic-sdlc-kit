# NEMESIS state model — ST-* mapping onto the application stages (T2.2)

Companion to `NEMESIS_SPEC.md` §6.1–§6.3 and ADR-0046. The SPEC defines a
13-state workflow table; the kit's application workflow has ten stages.
This record is the normative mapping: every ST-* id is accounted for, and
the status enum carries the three terminal/resumable states.

## Workflow states (SPEC §6.1)

| SPEC state | Kit stage | Status | Notes |
| --- | --- | --- | --- |
| ST-01 INTAKE | `intake` | in_progress | Classification + TaskContract (G-INTAKE requires `task-contract/1`). |
| ST-02 DISCOVERY | `discovery` | in_progress | Read-only investigation; context requires a brief. |
| ST-03 SPECIFICATION | `requirements` + `architecture` | in_progress | Design is split across the two stages the kit already has; G-SPEC guards both. |
| ST-04 PLANNING | `planning` | in_progress | DAG + ownership; G-PLAN. |
| ST-05 APPROVAL | (folded into `planning` → `scaffolding`) | in_progress | The kit's criteria lock (ADR-0033) is the recorded human approval; G-APPROVAL guards the `planning` exit alongside G-PLAN. |
| ST-06 EXECUTION | `scaffolding` + `implementation` | in_progress | Controlled TDD loop; G-EXEC guards `implementation`. |
| ST-07 VERIFICATION | `verification` | in_progress | Impact-based checks; G-VERIFY (evidence freshness enforced since Phase 1). |
| ST-08 REVIEW | `review` | in_progress | Independent review; G-REVIEW. |
| ST-09 INTEGRATION | (folded into `review` → `release`) | in_progress | Reconcile + CI on the intended commit; G-INTEGRATION guards the `review` exit alongside G-REVIEW. |
| ST-10 RELEASE_READINESS | `release` | in_progress | GO / CONDITIONAL_GO / NO_GO inputs land here; G-RELEASE guards `complete`. |
| ST-11 RELEASED | `release` | completed | `complete` from `release` is the released terminal. |
| ST-12 RETROSPECTIVE | (post-completion) | completed | Memory promotion runs after release; the application machine treats completion as terminal, and retrospective work is driven by the journal/retro tooling. |

## Status states

| SPEC state | Kit status | Notes |
| --- | --- | --- |
| ST-B BLOCKED | `blocked` | Gate failed or context incomplete; the stage is preserved, the blocking gate ids and reason are recorded, and `resume` re-evaluates the SAME gate. |
| ST-F FAILED | `failed` | Terminal; a new approved attempt is required. |
| ST-C CANCELLED | (no direct status) | The kit has no cancelled status; withdrawal closes the run as failed with a recorded reason. A future amendment may add it if a caller needs the distinction. |

Session bootstrap (SPEC §7.0) precedes ST-01 and is guarded by G-PREFLIGHT
on `start` — the kit models it as the `pending → in_progress` entry
transition at `intake`.

## Transition table legality (SPEC §6.2)

The rows live today wherever both endpoints exist: entry (`start`, gated
G-PREFLIGHT), each forward `advance` (gated per `gates.ts`, context
validated per `validators.ts`), `complete` from `release` only (G-RELEASE),
`revise` backwards only, `block`/`fail` ungated failure paths, and `resume`
re-evaluating the recorded gate. Illegal transitions — advance from the
last stage, `complete` from a non-release stage, forward `revise`, and any
transition out of a terminal status — return errors, never a moved stage.
Skipped-by-mode states are recorded as N/A, never as PASS (SPEC §6.2
footnote).

## Checkpoints

Every transition that persists writes the state atomically and a
digest-verified checkpoint beside it (§6.3 rule 5): the TDD run store
since Phase 1, the application workflow since this record. A checkpoint
whose state no longer matches its digest is corrupt evidence, never a
fresh state.
