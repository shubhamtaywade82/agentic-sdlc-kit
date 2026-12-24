# Audit: `agentic-runtime`

- Snapshot date: 2026-12-24
- Status: **Unaudited**. This record is a source-control state snapshot and a code inspection. It is not a behavior audit and it is not acceptance evidence.
- Proposed local role: Undetermined pending audit. The Phase 0 audit lists it as `agent-runtime-typescript`.
- Path: `/home/nemesis/projects/nemesis-workspace/agent-harnesses/agentic-runtime`
- Revision control: Git repository
- Default branch: `main`
- Origin/main head: `7f3b8f1` (`7f3b8f1190a90e7a77c5c93dc401de1e0b0245c4`), 2026-12-21T02:10:09+05:30, docs commit adding the UEO integration pointer
- Local branch: `main` at `7f3b8f1` (clean)
- Dirty working-tree entries: 0
- Latest tag observed: none (package `@nemesis-oss/agentic-runtime` `0.2.1`)
- Integration pointer (`docs/integrations/universal-engineering-orchestration.md`): present on origin/main and locally (status Unaudited)
- Agent instruction pointer: `AGENTS.md` present (UEO section present)

## What this repository is

A model-agnostic TypeScript runtime for autonomous agents: Brain, Hands, Memory and Loop pillars, with a normalized capability layer (native tools plus MCP), hardware-aware concurrency, human approval gates, progressive tool discovery, dispute resolution and terminal report sealing. It has its own `orchestration` module.

## UEO-relevant inspection (read only)

- The repository has no UEO-related code beyond the integration pointer. No reference to universal engineering orchestration, work packages, acceptance scenarios or roadmap stages appears in its source.
- It has an `orchestration/` directory, which overlaps in name with the role claimed for `nexum` (agent harness and autonomous engineering orchestration). Whether the two overlap in behavior, or whether one depends on the other, was not established.
- It is not a consumer of the Kit's contracts: `package.json` declares peers `@nemesis-oss/ollama-sdk` and `zod`, with no `@agentic-sdlc-kit/*` dependency. Registry corrected 2026-12-24 from `verified` to `unverified`.
- It is not listed as a consumer of the Kit's contracts in the Phase 0 audit, and it has no UEO integration beyond the pointer.
- CI at `7f3b8f1`: `.github/workflows/ci.yml` (lint/build/test Node 22/24, zod 3.22/3.24 compatibility, tarball consumer verification) and advisory `ai-review.yml`.

## Proposed role, confirmed or rejected

- Role: **undetermined pending audit**. The repository is a runtime, not a confirmed provider or host for UEO.
- Universal work lifecycle, policy approval, evidence acceptance or completion authority: rejected. It must not own any of these.
- No decision has been made about whether it is a provider, a host, or neither.
- Default outcome for D5: excluded from AE-07 with a documented reason; inclusion requires a separate approved work package after role audit.

## Limits of this record

- The overlap with `nexum` is unverified. The Phase 0 audit lists `agentic-runtime` as SHA-only.
- No acceptance evidence exists.
- The active pull requests were not reviewed for code content (none open).

## Evidence

- Phase 0 audit: `docs/audits/ecosystem-phase0-2026-12-20/ECOSYSTEM_AUDIT.md` section A1 and the repository and commit matrix.
- Migration map: `ECOSYSTEM_MIGRATION_MAP.md` (target repository responsibilities).
- Registry: `ecosystem/registry.json` (`agentic-runtime`), observed head `7f3b8f1`.
