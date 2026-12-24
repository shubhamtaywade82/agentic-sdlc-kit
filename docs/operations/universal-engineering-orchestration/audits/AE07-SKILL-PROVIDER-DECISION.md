# Audit: AE-07 skill and knowledge provider decision

- Snapshot date: 2026-12-24
- Status: **Decision recorded (design-time)**. Not a behavior audit or acceptance evidence.
- Decision: For AE-07, count **one domain skill pack** (`node-agent-skills`) plus **one knowledge provider** (`agent-memory-kit` via a controlled `MemoryPort` double) as the two required providers. `operator-persona-skills` is **advisory only** and is not counted as a domain skill pack. No artificial repository or stack is added.

## Basis

- The AE-07 manifest (`fixtures/universal-engineering-orchestration/ae07-cross-repository/fixture.yaml`) requires two skill packs, but `operator-persona-skills` is advisory-only by programme rule (evidence and authority stay separate; skill packs never own lifecycle, policy approval, evidence acceptance or completion).
- `node-agent-skills` serves both fixture components (TypeScript/Node) with granular packs such as `node-change-impact-analysis`, `node-testing` and `node-code-review`.
- `agent-memory-kit` supplies knowledge/retrieval behind `MemoryPort` with provenance and review state; it is an optional knowledge provider, not a domain skill pack. Because AMK has no release and `docs/INTEGRATION.md` says the integration is not built, the deterministic fixture uses a controlled `MemoryPort` double and records live AMK integration as unverified; AMK's own CI verifies contract compatibility separately.
- Excluded packs: `ruby-agent-skills`, `react-agent-skills`, and any pack not serving the fixture stacks.

## Consequences

- The "at least two relevant providers selected granularly" D5 exit criterion is satisfied by one granular domain pack plus one knowledge provider, on documented rationale. This is recorded here rather than by inventing a second domain stack.
- `operator-persona-skills` may still be selected as advisory persona context in the fixture, but it is never the sole or second domain provider and never carries authority.
- If a future fixture requires a genuine second domain stack, it must be a real component needing that stack, not an artificial one.

## Evidence

- `docs/operations/universal-engineering-orchestration/audits/AE07-FIXTURE-CONTRACT.md`
- `docs/operations/universal-engineering-orchestration/plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md` sections 4 and 10 (risk 5)
- `docs/operations/universal-engineering-orchestration/CURRENT_STATUS.md`
