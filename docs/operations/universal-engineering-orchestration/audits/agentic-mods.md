# Audit: `agentic-mods`

- Snapshot date: 2026-12-24
- Status: **Audited (host adapter boundary)**. This record is a source-control state snapshot and a code inspection. It is not a behavior audit and it is not acceptance evidence.
- Proposed local role: Host adapter (Claude Code). Confirmed as the integration surface; authority boundaries audited: the host must not own work lifecycle, policy approval or completion authority.
- Path: `/home/nemesis/projects/nemesis-workspace/developer-integrations/agentic-mods`
- Revision control: Git repository
- Default branch: `main`
- Origin/main head: `43f01bb` (`43f01bb5e71f4d28d1e7581e7166d86333d37633`), 2026-12-23T12:30:43+05:30, PR #60
- Local branch: `feat/workflow-conductor-universal-route` at `5529d96` (dirty; preserved, not reset)
- Dirty working-tree entries: 7 (2 modified, 5 untracked)
- Latest tag observed: none
- Integration pointer (`docs/integrations/universal-engineering-orchestration.md`): absent on origin/main and locally; no pointer committed or uncommitted
- Agent instruction pointer: `AGENTS.md` present; no UEO reference on origin/main

## What this repository is

A Claude Code plugin marketplace: 49 native mods plus 4 vendored Kit plugins. Each mod is an independent plugin built from one shared core library. At `10fb352` that library declares Kit dependencies (`packages/core/package.json:13-14`), so it is not dependency-free. The role relevant to UEO is the Claude Code host adapter: progress and approval interaction, plus the workflow and TDD conductors.

## UEO-relevant inspection (read only)

- `packages/core/src/verification.ts` and `packages/core/src/trace.ts` are the core surfaces that host-adapter code builds on.
- The TDD conductor keeps the TDD phase in the host store; the Kit decides each transition through `nextTddGatePhase`, re-exported from `@agentic-sdlc-kit/core/tdd-gate` (at `10fb352`: `mods/tdd-conductor/src/register.tsx:15` imports it and `:225`, `:235`, `:249`, `:263` call it; `packages/core/src/kit-tdd.ts:14-18` re-exports it).
- The workflow conductor reaches only two of the Kit's seven workflows (count as recorded on the branch; not re-checked) through `packages/core/src/kit-bridge.ts:62` (`feature-development`, `bug-fix`; at `10fb352`).
- The repository ships `mods/` and `plugins/` content that duplicates names in the Kit, so ADR-ECO-003 is not complete.
- Host CI conformance: the OpenCode runner and CI job exist on Kit `main`; `agentic-mods` has no equivalent runner of its own.
- Contract dependency verified: `packages/core/package.json` depends on `@agentic-sdlc-kit/contracts` and `@agentic-sdlc-kit/core` `2.15.0`; `plugins/PROVENANCE.json` pins `sdlc-guard`, `secret-guard`, `model-router`, `run-observer` to Kit `v2.15.0` commit `644c4e30e0d66bcdd2aa160d627f994445c44c4b`; `vendored-sync.yml` verifies byte equality and runs Kit plugin tests against vendored bytes.
- CI at `43f01bb`: `check.yml` (offline release gate, Claude matrix `2.1.330`/latest, manual live-smoke) and `vendored-sync.yml` both success.

_Added from the unmerged branch `docs/universal-engineering-orchestration`, traced at commit `6baccf3`: the candidate-lead section on 2026-12-21, the other sections on 2026-12-22. `mods/workflow-conductor/src/register.tsx` and `mods/tdd-conductor/src/register.tsx` differ between `6baccf3` and `10fb352` (an ancestor of the snapshot's origin/main head `43f01bb`; not re-checked there), so the conductor line numbers below were re-checked on 2026-12-24: unmarked lines are at `6baccf3`, and lines marked `10fb352` are at that commit. Branch traces are not counted per gate D0-2026-12-23. Read-only grep on 2026-12-24: at `10fb352`, `workflow-conductor/src/register.tsx` has no `loadRun` or `saveRun`, and its only `'run'` literal is the `run` subcommand at L180 (`loadKitRun` is present), so the `loadRun`/`saveRun` citations and the legacy-run bullets below have no match at `10fb352`._

## Candidate lead: host adapter (terminology only, no single component)

- **No single `HostAdapter` component exists.** "Host adapter" is terminology in `packages/core/src/trace.ts:52` and `verification.ts:15`, not a component. The actual code is a collection of independent, thin per-mod adapters to Claude Code's event API.
- No source file imports `@agentic-sdlc-kit/*` at `6baccf3`; at `10fb352`, `packages/core/src/kit-tdd.ts:10,18` imports `@agentic-sdlc-kit/core/tdd-gate` and `packages/core/package.json:13-14` declares the Kit packages. Over the `$.process.run` channel, the Kit is an external CLI.
- TDD phase lives in the host store (`$.store`), not in the Kit journal.
- Only two of the Kit's seven workflows are reachable from Mods (count as recorded on the branch; not re-checked).

## State writes

- `$.store` keys, in the two conductors: `phase` and `exception` (tdd-conductor); `governed` (tdd-conductor, `10fb352` only; absent at `6baccf3`); `kitRun` (workflow-conductor); `run` (workflow-conductor, `6baccf3` only; absent at `10fb352`). `conductor` (workflow-conductor) and `gate` (tdd-conductor) are UI atoms, not store keys. `context` is a kit-bridge UI atom and is never written to `$.store`.
- Files under `.agentic-mods/`: `tdd.json` (config, read), `tdd-exceptions.log` (append), `tasks/<task>/*.md` (artifacts), `plan.json`, `contract.json`, `behavior/*.json`, `architecture-baseline.json` (architecture-guard writes `config.baselineFile`, default at `packages/core/src/config.ts:88`), `release/checklist.md` (release-conductor; reads `release.json`), `findings.json` (review-tracker), `audit/command-guard.jsonl` (command-guard), `audit/firewall.jsonl` (mod-firewall), `incidents/<id>.jsonl` and `incidents/<id>-postmortem.md` (incident-timeline), `ledger.json` (learning-ledger).

## State readers

- Store reads mirror writers; `loadRun` at `workflow-conductor/src/register.tsx:253` (6baccf3 only; absent at `10fb352`), `loadKitRun` at `:357`.
- File reads: `tdd-conductor` (L22 `tdd.json`; exception log at L111), `change-contract` (L35), `workflow-conductor` (L302/L317 artifacts), `change-planner` (L19), `incident-timeline` (L76), `learning-ledger` (L18), `architecture-guard` (L60), `release-conductor` (L68), `review-tracker` (L38), `contract-compatibility-guard` (L16, `compat.json`), `observability-verifier` (L18, `observability.json`).

## External consumers

- Claude Code plugin marketplace (53 entries). No npm/runtime consumers inside the repo.
- The Kit is invoked as an external CLI via `$.process.run` (workflow-conductor shells out to `kit`, `kit next`, `kit feature start`, etc.).

## Approval interaction

- At `6baccf3`, `workflow-conductor` uses `$.ui.ask` (L605) for deferral approval; this call is not present at `10fb352`. `command-guard` uses `$.ui.ask` (`src/register.tsx:102`, both commits) for a separate command-confirmation approval. `evidence-gate` gates git actions by running checks. `tdd-conductor` guards production `Edit`/`Write`/`NotebookEdit` calls by TDD phase. These are mod-level guards, not a unified host adapter.

## Progress render

- `ui.render` handlers: workflow `AbovePrompt` (L662) and `Pane` (L675). Many mods use `band`/`$.ui.resolve`. Atoms hold pane state.

## Disconnect and reconnect

- No explicit reconnect logic found. Mods rely on persistent `$.store`/`$.fs` and re-register commands on `session.start` (e.g. tdd L84, workflow L495). Store lifetime across process restarts is unverified.

## TDD conductor lifecycle

- Phase state: `$.store` keys `phase` (`phaseOf` L38; `publish` L45 writes the store at L51) and `exception` (set at L109 and L125; read at L79 and L102). Gate atom `gate` (L18) updated in `publish` (L52).
- Write: `/tdd-cycle red|green|...` calls `publish` -> `$.store.set('phase')` + atom update; exception sets `$.store.set('exception', true)` and appends `tdd-exceptions.log`.
- Read: `phaseOf` on every guard and command.
- Recovery: none explicit; phase persists in store; `session.start` only registers command. Unverified whether store survives process restart.

## Workflow conductor lifecycle

- Legacy run (6baccf3 only; absent at `10fb352`): `$.store` key `run` (L253 `loadRun`, L258 `saveRun`); atom `conductor` updated in `saveRun` L262. Artifacts under `.agentic-mods/tasks/<task>/*.md`.
- Kit run: `$.store` key `kitRun` (L357 `loadKitRun`, L439 set) stores only `{workflow, featureId}`; kit owns run state; mod republishes pane from `kit next`.
- Recovery: legacy reads `run` on command (6baccf3 only; absent at `10fb352`); kit reads pointer then queries kit. No migration/recovery code beyond load. Unverified: behavior if store missing/corrupt.

## Proposed role, confirmed or rejected

- Host adapter for Claude Code: not confirmed (candidate lead) as the integration surface. Branch trace: the surface is thin per-mod adapters, not a single component.
- Universal work lifecycle, policy approval or completion authority: rejected. The host must not own these.
- TDD phase and completion: not yet audited. The TDD phase lives in the host store, and the Kit journal is not the state of record. A branch trace at 6baccf3, an ancestor of 10fb352 and of origin/main head 43f01bb, covers state and recovery; it is not counted per gate D0-2026-12-23 (see TDD conductor lifecycle above).

## Limits of this record

- The TDD conductor and the workflow conductor were read at the file level only. Their consumers, state writes and completion paths were not traced. A branch trace at 6baccf3, an ancestor of 10fb352 and of origin/main head 43f01bb, covers state writes, reads and recovery but is not counted per gate D0-2026-12-23; the legacy run path is absent at 10fb352 and was not re-traced there (see the conductor lifecycle sections above); their completion paths remain untraced.
- No acceptance evidence exists for any host integration.
- The local feature branch was not reviewed for code content; it is preserved untouched.

## Evidence

- Phase 0 audit: `docs/audits/ecosystem-phase0-2026-12-20/ECOSYSTEM_AUDIT.md` sections A6, A8, A9 and B.
- Migration map: `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` and `ECOSYSTEM_MIGRATION_MAP.md`.
- Consumer and state inventory: `audits/CONSUMER-STATE-INVENTORY.md`. Its 2026-12-22 section records a branch inspection of this repository at 6baccf3, an ancestor of origin/main head 43f01bb, which is not counted per gate D0-2026-12-23.
- Registry: `ecosystem/registry.json` (`agentic-mods`), observed head `43f01bb`.
