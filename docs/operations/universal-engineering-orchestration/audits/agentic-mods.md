# Audit: `agentic-mods`

- Snapshot date: 2026-12-22
- Status: **Traced**. This record is a source-control state snapshot and a code inspection. It is not a behavior audit and it is not acceptance evidence.
- Proposed local role: Host adapter (Claude Code). Confirmed as the integration surface; authority boundaries not yet audited.
- Path: `/home/nemesis/projects/nemesis-workspace/developer-integrations/agentic-mods`
- Revision control: Git repository
- Branch: `chore/neutral-spec-references`
- Commit: `6baccf3` (`6baccf38a5f17d34991b2b3a2b68ddc9eb3caa3a`)
- Last commit date: 2026-12-17
- Dirty working-tree entries: 9
- Integration pointer (`docs/integrations/universal-engineering-orchestration.md`): present, not committed
- Agent instruction pointer: none (no `AGENTS.md` or `CLAUDE.md` at the repository root)

## What this repository is

A Claude Code plugin marketplace: 49 native mods plus 4 vendored Kit plugins. Each mod is an independent plugin built from one shared, dependency-free core library. The role relevant to UEO is the Claude Code host adapter: progress and approval interaction, plus the workflow and TDD conductors.

## UEO-relevant inspection (read only)

- `packages/core/src/verification.ts` and `packages/core/src/trace.ts` are the core surfaces that host-adapter code builds on.
- The TDD conductor keeps the TDD phase in the host store; the Kit decides each transition through `nextTddGatePhase`, re-exported from `@agentic-sdlc-kit/core/tdd-gate` (`mods/tdd-conductor/src/register.tsx:38-52`, `packages/core/src/kit-tdd.ts:1-19`).
- The workflow conductor reaches only two of the Kit's seven workflows through `kit-bridge.ts:62` (`feature-development`, `bug-fix`).
- The repository ships `mods/` and `plugins/` content that duplicates names in the Kit, so ADR-ECO-003 is not complete.
- Host CI conformance: the OpenCode runner and CI job exist on Kit `main`; `agentic-mods` has no equivalent runner of its own.

## Candidate lead: host adapter (confirmed as terminology only)

- **No single `HostAdapter` component exists.** "Host adapter" is terminology in `packages/core/src/trace.ts:52` and `verification.ts:15`, not a component. The actual code is a collection of independent, thin per-mod adapters to Claude Code's event API.
- No source file imports from `@agentic-sdlc-kit/*`. The Kit is treated as an external CLI invoked via `$.process.run`.
- TDD phase lives in the host store (`$.store`), not in the Kit journal.
- Only two of the Kit's seven workflows are reachable from Mods.

## State writes

- `$.store` keys: `phase`, `exception`, `run`, `kitRun`, `conductor`, `gate`, `context` (in `mods/workflow-conductor/src/register.tsx` and `mods/tdd-conductor/src/register.tsx`).
- Files: `.agentic-mods/tdd.json` (config), `.agentic-mods/tdd-exceptions.log` (append), `.agentic-mods/tasks/<task>/*.md` (artifacts), `.agentic-mods/plan.json`, `.agentic-mods/contract.json`, `.agentic-mods/behavior/*.json`, `.agentic-mods/lessons.json`, `.agentic-mods/incident-timeline.jsonl`, postmortem markdown, `.agentic-mods/architecture-guard/*`, `.agentic-mods/release-conductor/*`, `.agentic-mods/review-tracker/*`, `.agentic-mods/command-guard/*`.

## State readers

- Store reads mirror writers; `loadRun` at `workflow-conductor/src/register.tsx:252`, `loadKitRun` at `:356`.
- File reads: `tdd-conductor` (L22 `tdd.json` + exception log), `change-contract` (L35), `workflow-conductor` (L302/L317 artifacts), `change-planner` (L19), `incident-timeline` (L76), `learning-ledger` (L18), `architecture-guard` (L60/L132), `release-conductor` (L68), `review-tracker` (L38), `contract-compat-guard` (L16), `observability-verifier` (L18).

## External consumers

- Claude Code plugin marketplace (53 entries). No npm/runtime consumers inside the repo.
- The Kit is invoked as an external CLI via `$.process.run` (workflow-conductor shells out to `kit`, `kit next`, `kit feature start`, etc.).

## Approval interaction

- Only `workflow-conductor` uses `$.ui.ask` (L604) for deferral approval. `evidence-gate` gates git actions by running checks. `tdd-conductor` guards production `Edit`/`Write`/`NotebookEdit` calls by TDD phase. These are mod-level guards, not a unified host adapter.

## Progress render

- `ui.render` handlers: workflow `AbovePrompt` (L663) and `Pane` (L676). Many mods use `band`/`$.ui.resolve`. Atoms hold pane state.

## Disconnect and reconnect

- No explicit reconnect logic found. Mods rely on persistent `$.store`/`$.fs` and re-register commands on `session.start` (e.g. tdd L84, workflow L493). Store lifetime across process restarts is unverified.

## TDD conductor lifecycle

- Phase state: `$.store` keys `phase` (L44 `phaseOf`, L56 `publish`) and `exception` (L102). Gate atom `gate` (L15) published via `update`.
- Write: `/tdd-cycle red|green|...` calls `publish` -> `$.store.set('phase')` + atom update; exception sets `$.store.set('exception', true)` and appends `tdd-exceptions.log`.
- Read: `phaseOf` on every guard and command.
- Recovery: none explicit; phase persists in store; `session.start` only registers command. Unverified whether store survives process restart.

## Workflow conductor lifecycle

- Legacy run: `$.store` key `run` (L252 `loadRun`, L256 `saveRun`); atom `conductor` updated in `saveRun` L262. Artifacts under `.agentic-mods/tasks/<task>/*.md`.
- Kit run: `$.store` key `kitRun` (L356 `loadKitRun`, L439 set) stores only `{workflow, featureId}`; kit owns run state; mod republishes pane from `kit next`.
- Recovery: legacy reads `run` on command; kit reads pointer then queries kit. No migration/recovery code beyond load. Unverified: behavior if store missing/corrupt.

## Proposed role, confirmed or rejected

- Host adapter for Claude Code: confirmed as the integration surface (thin per-mod adapters, not a single component).
- Universal work lifecycle, policy approval or completion authority: rejected. The host must not own these.
- TDD phase and completion: not yet audited. The TDD phase lives in the host store, and the Kit journal is not the state of record.

## Limits of this record

- The TDD conductor and the workflow conductor were read at the file level only. Their consumers, state writes and completion paths were not traced.
- No acceptance evidence exists for any host integration.
- The active pull requests (#51, #157, #155, #154) were not reviewed for code content.

## Evidence

- Phase 0 audit: `docs/audits/ecosystem-phase0-2026-12-20/ECOSYSTEM_AUDIT.md` sections A6, A8, A9 and B.
- Migration map: `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` and `ECOSYSTEM_MIGRATION_MAP.md`.
- Consumer and state inventory: `audits/CONSUMER-STATE-INVENTORY.md` (nexum and agentic-mods now traced).
  EOF
  echo "agentic-mods audit record updated with deep trace"
