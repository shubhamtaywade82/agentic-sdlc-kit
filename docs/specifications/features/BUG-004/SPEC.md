# BUG-004: Share the Ownership-Aware Directory Lock With the Journal

## Overview

The execution journal serializes appends with a lock file whose stale reclaim is `stat()` → age check → `unlink(path)` (`packages/core/src/workflows/journal.ts:116-140`), and whose release unlinks the path unconditionally (`:197-202`). The CLI spend ledger already uses a stronger protocol: a directory created with `mkdir`, a holder claim carrying the process id, a per-acquisition nonce, and the process start identity, plus identity-checked liveness and own-nonce release (`packages/cli/src/application/external-mcp/ledger-lock.ts:1-236`, hardened in #185).

This bug replaces the journal's weaker lock with the ledger protocol by moving that protocol into `packages/core` as a shared primitive. The extraction is integral to the fix, not opportunistic cleanup: the journal cannot import `packages/cli` (architecture invariant), and keeping a second copy of the protocol would recreate the divergence this bug is about.

## Problem

1. **Expected:** journal appends serialize through the same ownership-aware cross-process lock as the spend ledger. A live holder is never reclaimed by elapsed time, a release removes only the claim that acquisition wrote, and a crashed holder is reclaimed from its process identity.
2. **Actual:** the journal lock has three unsafe orderings:
   - **TOCTOU on reclaim.** A reclaimer stats a stale lock, the holder releases, a new writer creates a fresh lock, and the reclaimer unlinks the fresh lock by path. Two writers then enter `writeLockedEvent` and can fork `seq`/`prevHash`.
   - **Release deletes a foreign lock.** If a holder runs past `LOCK_STALE_MS` (30s), another process reclaims the lock and acquires it. The first holder's `finally` then closes its handle and unlinks `lockFile`, deleting the second holder's lock.
   - **Time alone steals a live holder.** Any critical section longer than 30s is treated as dead; no PID, start identity, or nonce check exists.

Impact: duplicate `seq` values or a wrong `prevHash` can be written, and `verifyJournal` then reports a violation for a journal both processes considered valid. The journal is observability, never authority (ADR-0021 §3), so this is not an authorization bypass, but evidence integrity is the journal's purpose.

## Scope

### In Scope

- Add `packages/core/src/locking/directory-lock.ts` with the directory lock protocol moved from the CLI ledger: `mkdir` acquisition, holder claim (pid, nonce, start identity when readable), identity-checked liveness, reclaim of unreadable claims only after the stale window, own-nonce release, bounded wait, and a typed timeout error.
- Export the primitive (and `processStartIdentity`) from the core barrel so the CLI can consume it.
- Use it in `packages/core/src/workflows/journal.ts` for `<journal>.lock`; delete `tryReclaimStaleLock`, `acquireJournalLock`, and the unconditional release unlink; update the file header to describe the shared lock.
- Make `packages/cli/src/application/external-mcp/ledger-lock.ts` a thin wrapper over the core primitive while preserving `ledgerLockPath`, `LEDGER_WAIT_MS`, `LedgerLockedError`, `processStartIdentity`, and `withLedgerLock(projectRoot, work, waitMs)`.
- Reclaim a stale *regular file* left at a lock path by an older kit version; a fresh regular file is left alone and the caller times out.

### Out of Scope

- Changing the 5s wait or 30s stale defaults, or making the journal authoritative.
- New dependencies, native modules, or kernel-provided locks. The residual four-operation reclaim race documented for the ledger protocol remains documented, not eliminated.
- Rewriting or migrating existing journal contents, or changing journal hash/format.
- Technology-neutrality baselines and unrelated lock users (none today).

## Actors

- JournalWriter: appends hash-chained events for one feature run and must never fork the chain.
- SpendLedgerCaller: the CLI tool broker that serializes approval spend checks and the `started` append.
- DirectoryLock: the shared primitive that owns acquisition, liveness, reclaim, and release semantics.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Journal append locking | replace | `packages/core/src/workflows/journal.ts:116-140,197-202` |
| Cross-process directory lock protocol | move | `packages/cli/src/application/external-mcp/ledger-lock.ts:1-236` |
| Process start identity and cache | move | `packages/cli/src/application/external-mcp/ledger-lock.ts:75-104` |
| State-root path for the spend ledger | reuse | `packages/core/src/workflows/state-root.ts:48` |
| Core barrel export | extend | `packages/core/src/index.ts:1-40` |
| Journal concurrency test | reuse | `packages/core/src/workflows/journal.test.ts:129-145` |
| Ledger lock behavior tests | reuse | `packages/cli/src/application/external-mcp/ledger-lock.test.ts:25-165` |
| Tool-broker lock call sites | reuse | `packages/cli/src/application/external-mcp/tool-broker.ts:33,320-330` |

## Functional Requirements

- FR-001: `withDirectoryLock(dir, work, options)` acquires the lock by creating `dir` with `mkdir` and must never run two holders' work concurrently.
- FR-002: The holder writes a claim containing its pid, a nonce unique to the acquisition, and its process start identity when the platform reports one.
- FR-003: A claim whose process is alive and, when recorded, whose start identity still matches is never reclaimed, however old the lock directory is.
- FR-004: A claim whose process is gone, or whose recorded identity no longer matches the live process at that pid, is reclaimed.
- FR-005: A claim that cannot be read is reclaimed only when the lock directory is older than the stale window.
- FR-006: Release removes the holder file and then the directory only when the claim still carries this acquisition's nonce; a re-taken lock is left for its new holder.
- FR-007: Waiting is bounded; the primitive throws `DirectoryLockTimeoutError` when it cannot acquire within the wait.
- FR-008: The journal acquires `<journal>.lock` through the shared primitive and no longer contains `tryReclaimStaleLock`, `acquireJournalLock`, or an unconditional lock-path unlink.
- FR-009: The CLI ledger lock delegates to the shared primitive and maps a timeout to `LedgerLockedError`; its public exports and call signature are unchanged.
- FR-010: A stale regular file at the lock path (a lock left by an older kit version) is unlinked and the acquisition retried; a fresh regular file is left in place and the caller times out.
- FR-011: The journal keeps its invariant that append failures never throw: a lock timeout returns an error `Result` and the caller continues.

## Non-Functional Requirements

- NFR-001: No new runtime or dev dependency; the primitive uses only Node built-ins and core-local modules.
- NFR-002: `scripts/check-architecture.ts` still passes: core imports only `contracts`, and the CLI imports only `core`/`contracts`.
- NFR-003: The ledger's observable behavior is preserved; its existing tests pass without assertion changes.
- NFR-004: One lock implementation exists in the repository after the change; no second protocol copy remains.

## Acceptance Criteria

- ACC-001: New core tests prove mutual exclusion, non-reclaim of a live holder past the stale window, reclamation of a dead holder and of a reused pid, stale-only reclamation of unreadable claims, and preservation of a foreign claim on release; all pass.
- ACC-002: A journal regression test asserts that `journal.ts` delegates to `withDirectoryLock` and no longer contains `tryReclaimStaleLock`; the existing concurrent-append test still produces one verified hash chain.
- ACC-003: A ledger regression test asserts that `ledger-lock.ts` delegates to the shared primitive and no longer defines `acquire`, `reclaim`, `writeClaim`, or `readStartIdentity`; every existing ledger-lock test passes unchanged.
- ACC-004: A stale regular file at the lock path is reclaimed and the waiting caller proceeds; a fresh regular file is neither deleted nor treated as acquired.
- ACC-005: `pnpm run verify` passes, including the architecture, build, lint, typecheck, unit, and tooling lanes.
- ACC-006: `kit journal BUG-004 --verify` reports a complete Red → Green → Refactor evidence chain for every task.

## Edge Cases

- A claim file is truncated, empty, or yields a non-numeric pid: treated as unreadable, reclaimed only after the stale window.
- The claimed pid is alive but belongs to a later process (pid reuse): the recorded start identity mismatches and the lock is reclaimed.
- The platform cannot report a start identity: the claim falls back to pid liveness only, as the ledger does today.
- A holder stalls past the stale window but is alive: the lock is kept and the waiter times out; the holder's release still removes only its own nonce.
- A lock left by an older kit version is a regular file, not a directory: a stale one is unlinked, a fresh one is waited on.
- Concurrent appends in one process still serialize and chain correctly.

## Dependencies

- Issue #249 (this defect) and #185 (ledger-lock identity hardening).
- ADR-0021 §3 (hash-chained journal; observability never authority).
- Architecture invariant: `core` imports only `contracts`; `cli` imports `core` and `contracts`.

## Risks

- RISK-001 (medium): Moving the protocol across packages can break ledger callers or error mapping. Mitigation: keep the wrapper API and tests unchanged; the final verify runs the CLI and tool-broker tests.
- RISK-002 (low): The legacy regular-file reclaim uses `unlink` by path. `unlink` cannot remove a directory, so a concurrently created live lock directory is not affected.
- RISK-003 (low): The residual four-operation reclaim race remains, as documented for the ledger. Closing it needs a kernel lock, which is out of scope.

## Open Questions

- Q-001: None. The protocol and its accepted residual race are already documented in the ledger implementation. (resolved)
