# Audit: agent-memory-kit readiness decision

- Snapshot date: 2026-12-24
- Status: **Decision recorded (design-time)**. Not a behavior audit or acceptance evidence.
- Decision: `agent-memory-kit` remains an **optional knowledge provider** for D5 using a controlled `MemoryPort` test double. Live integration is **unverified** and requires a release plus trust-boundary work before any support claim.

## Basis

- AMK `origin/main` at `d2f71e7` (`d2f71e70b9ac064630d42d95ef3d5a4a2b4f45a9`), version `0.1.0`, no tags or release.
- `docs/INTEGRATION.md` states the integration is not built; ADR-ECO-009 requires MEM-018 and MEM-019 first.
- Contract evidence exists: `package.json` pins `@agentic-sdlc-kit/contracts` `2.15.0`; `src/adapters/memory-port.ts` implements `MemoryPort` as `AgentMemoryPort`; `test/memory-port.test.ts` and `test/mem-018-conformance.test.ts` verify contract compatibility.
- Open limits (`docs/SECURITY_EVIDENCE_MATRIX.md`): MEM-019 partial (F16 retains `node:sqlite` under Node >= 22.16.0, loopback-only providers, persisted projectId); host `.mcp.json` trust boundary open; no encryption at rest or auth; legacy backups may retain unredacted rows; retention/export CLI absent.
- Registry records AMK as `integrationStatus: unverified`, `adoptionStatus: not-adopted`, `releaseAuthorityStatus: unverified`, with no consumers.

## Consequences for D5

- D5 treats AMK as an optional knowledge provider with a deterministic `MemoryPort` double; unavailable memory degrades with a limitation. Live AMK integration is recorded as unverified.
- No AMK code change is required for D5. AMK changes only under a later approved work package (D6 memory-provider integration/hardening) with its own PR and CI.
- No support claim for AMK-backed memory until release, trust-boundary enforcement and conformance tests pass.

## Evidence

- `docs/operations/universal-engineering-orchestration/audits/agent-memory-kit.md`
- `docs/operations/universal-engineering-orchestration/audits/AE07-FIXTURE-CONTRACT.md`
- `docs/operations/universal-engineering-orchestration/plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md` sections 3, 4 and 10
