# Audit: AE-07 fixture and contract relationship

- Snapshot date: 2026-12-24
- Status: **Audited (fixture and contract relationship)**. This record is a source-control and contract inspection. It is not a behavior audit and it is not acceptance evidence.
- Purpose: close D4 item 9 (audit the AE-07 fixture/contract relationship) without starting D5 code.

## Selected primary pair

- Producer: `agentic-sdlc-kit` (canonical owner of work contracts, lifecycle, policy, evidence).
- Consumer: `agentic-mods` (Claude Code host adapter and genuine Kit consumer).

This is a real, already-pinned contract dependency, not an artificial multi-repository count.

## Contract evidence

- Mods `plugins/PROVENANCE.json` pins four vendored Kit plugins (`sdlc-guard`, `secret-guard`, `model-router`, `run-observer`) to Kit release `v2.15.0` at commit `644c4e30e0d66bcdd2aa160d627f994445c44c4b`; generatedAt `2026-12-23T06:54:56Z`.
- Mods `packages/core/package.json` (`@agentic-mods/core` `0.1.0`) depends on `@agentic-sdlc-kit/contracts` and `@agentic-sdlc-kit/core` `2.15.0`.
- Mods `vendored-sync.yml` verifies provenance bytes and runs Kit plugin tests against the vendored bytes.
- Mods `check.yml` is the offline release gate; both workflows succeeded at `43f01bb` (2026-12-23).
- Kit registry lists `agentic-mods` as a consumer; corrected 2026-12-24 to remove `agentic-runtime` and `agent-runtime` (no Kit contract dependency).

## Fixture shape (proposed; no code yet)

- Isolated fixture repositories under `fixtures/universal-engineering-orchestration/ae07-cross-repository/` (both producer and consumer copied to temporary git repositories per test, as in AE-05), with controlled dirty state in each repository.
- A similarly named unrelated component must be present to test exclusion: Kit's own deprecated `mods/` marketplace scaffold (ADR-ECO-003) is the natural real exclusion; Ruby `agent-runtime` vs TypeScript `agentic-runtime` is the parallel naming hazard to encode in catalog cases.
- Real developer checkouts are never fixture inputs.
- The fixture manifest (`fixture.yaml`) currently has `runnable: false`, 16 assertions `not_run`, and `requiredClaims: []`; it becomes `runnable: true` only after the harness exists (D5).

## Knowledge providers

- Domain skill packs: `node-agent-skills` (granular packs such as `node-change-impact-analysis`, `node-testing`, `node-code-review`) and `operator-persona-skills` (cross-cutting advisory persona only). Excluded: `ruby-agent-skills`, `react-agent-skills`, and any pack not serving the fixture stacks.
- Knowledge/memory provider: `agent-memory-kit` via `MemoryPort`, bounded recall with provenance/review state; unavailable memory degrades with a limitation. Because AMK has no release and `docs/INTEGRATION.md` says the integration is not built, the deterministic fixture uses a controlled `MemoryPort` double and records live AMK integration as unverified; AMK's own CI (`test/memory-port.test.ts`, `test/mem-018-conformance.test.ts`) verifies contract compatibility separately.

## Limitation to resolve before D5 exit

`operator-persona-skills` is advisory only, while the AE-07 manifest requires two skill packs. Before D5 exit the gate review must either accept one domain pack plus one knowledge provider on documented rationale, or the fixture must include a genuine component needing a second relevant stack pack. Do not add an artificial repository or stack to pass a count.

## Exclusions

- `agentic-runtime` (TypeScript): role undetermined, no Kit contract dependency; excluded from D5 by default pending role audit. Distinct from Ruby `agent-runtime`.
- `agent-runtime` (Ruby): no Kit reference; gemspec depends on `ollama-client`; distinct naming hazard only.
- `ruby-agent-skills`, `react-agent-skills`: not serving the fixture stacks.
- Live AMK integration: unverified (no release/tag; host `.mcp.json` trust boundary open; MEM-019 partial).

## No implementation claims

This record audits the fixture/contract relationship only. No D5 code, contract, or harness exists yet. The AE-07 manifest remains `runnable: false`.

## Evidence

- Plan: `docs/operations/universal-engineering-orchestration/plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md` section 4.
- Audits: `audits/agentic-mods.md`, `audits/agent-memory-kit.md`, `audits/agentic-runtime.md`.
- Registry: `ecosystem/registry.json` and `ecosystem/observed.json` (refreshed 2026-12-24).
- Manifest: `fixtures/universal-engineering-orchestration/ae07-cross-repository/fixture.yaml`.
