# Migration risk register (MIG-001 — read-only inventory)

Baseline: 2026-12-17. Read-only risk inventory; no normative rules or behavior changes are ratified here.

- `MIG-R01`: URI/scheme changes could affect fingerprints if inputs change. Observed invariant: `computeFingerprint` (`packages/contracts/src/control-plane/fingerprint.ts`) hashes repo-relative paths and file byte hashes/`DELETED`, not URI schemes.
- `MIG-R02`: Configuration directory transitions could collide with existing `.nemesis/` (`ci-agent` manifest `.nemesis/ci-agent.yml`) or `~/.agentic-sdlc/projects` (`kit attach global` symlink store in `packages/cli/src/commands/attach-store.ts`). Any future dual-lookup or symlink rules require explicit `MIG-002` ratification.
- `MIG-R03`: Memory migration could risk data loss if destructive. Governed by `ADR-ECO-009` (`agent-memory-kit` ownership, non-destructive preservation, gated on `MEM-018`/`MEM-019`) with dry-run import checks tracked in `docs/implementation/shared-memory/PROGRESS.md`.
- `MIG-R04`: Package/API renames could break downstream consumers. `@nemesis-oss/*`, `@agentic-sdlc-kit/*`, and `@shubhamtaywade82/*` remain out of scope until separate versioning approval.
- `MIG-R05`: Premature removal of legacy aliases could break historical artifacts (`NEM-*`, `NEMESIS-*`, `NEMESIS-001..011`, `/nemesis`). Legacy removal is deferred until a separately approved deprecation proposal.
