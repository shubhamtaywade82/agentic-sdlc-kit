# Audit: `agentic-mods`

- Snapshot date: 2026-12-21
- Status: **Partially traced**. This record is a source-control state snapshot and a code inspection. It is not a behavior audit and it is not acceptance evidence.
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

- **No single `HostAdapter` component exists.** "Host adapter" is terminology only. The actual code is a collection of independent, thin per-mod adapters to Claude Code's event API (`register.tsx` files that subscribe to `session.start`, `tool.call`, `agent.spawn`, etc. and call into pure core logic).
- `packages/core/src/trace.ts:52`: "The host adapter pushes events as they arrive" — describes who feeds the `ExecutionTrace` store, not a component.
- `packages/core/src/verification.ts:15`: "the host adapter ... only supplies the imperative 'execute' and 'verify' effects" — describes who supplies effects to the pure `VerifyEngine`.
- The closest thing to a host adapter is `mods/trace/src/register.tsx`, which hooks session events and pushes nodes into an `InMemoryTrace` store. Its README calls it a "thin adapter wiring host events to the store."
- There is no dedicated progress/approval-interaction module. `evidence-gate` gates git actions; `tdd-conductor` guards production `Edit`/`Write` calls by TDD phase. These are mod-level guards, not a unified host adapter.
- No source file imports from `@agentic-sdlc-kit/*`. The Kit is treated as an external CLI invoked via `$.process.run`.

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
- Consumer and state inventory: `audits/CONSUMER-STATE-INVENTORY.md` (nexum only; this repository not yet traced).
