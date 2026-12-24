# Audit: agentic-runtime role decision

- Snapshot date: 2026-12-24
- Status: **Decision recorded (excluded by default)**. This is a source and package inspection, not a behavior audit or acceptance evidence.
- Decision: `agentic-runtime` is **excluded from D5 by default** and is not a D5 fixture, provider, host or consumer. Any future inclusion requires a separate approved work package.

## Basis

- Repository: `shubhamtaywade82/agentic-runtime`, default branch `main` at `7f3b8f1` (`7f3b8f1190a90e7a77c5c93dc401de1e0b0245c4`), package `@nemesis-oss/agentic-runtime` `0.2.1`.
- No Kit dependency: `package.json` declares only `zod-to-json-schema` as a dependency and `@nemesis-oss/ollama-sdk` + `zod` as peers. No `@agentic-sdlc-kit/*` reference anywhere in `src`.
- No UEO reference: no universal engineering orchestration, work packages, acceptance scenarios, MemoryPort, WorkRoute or work-kind reference in source.
- Overlapping but distinct surface: it has its own `orchestration/` (agent specs), `policy/` (approval providers), `capability/` (capability router and index), `session/`, `memory/` (context manager) and `router/`. These overlap in name with UEO concepts but are a general agent runtime, not a Kit consumer or host adapter.
- Audit status remains **Unaudited** (file-level inspection only; execution paths, state writes, completion and recovery paths not traced).
- Registry corrected on 2026-12-24 from `integrationStatus: verified` to `unverified` and `adoptionStatus: adopted` to `not-adopted`.

## Consequences for D5

- `agentic-runtime` is not in the AE-07 fixture, component catalog, scope classes or capability selection. The similarly named Ruby `agent-runtime` remains a naming hazard to encode in catalog exclusion tests.
- It is not a knowledge, memory, host or execution provider for D5.
- It may be reconsidered only through a dedicated approved work package (role audit, adapter contract, CI coverage, and a Kit release if contracts change). It is a candidate for the D6 routing-comparison slice only after that.

## Evidence

- `docs/operations/universal-engineering-orchestration/audits/agentic-runtime.md`
- `ecosystem/registry.json` and `ecosystem/observed.json` (refreshed 2026-12-24)
- `docs/operations/universal-engineering-orchestration/plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md` sections 3 and 10
