# SMP-004: SQLite driver spike (DR-1)

> **Superseded in part by ADR-ECO-009 (2026-12-16).** Kept as history. Where this document describes the Kit's `packages/memory` as the memory authority, or `agent-memory-kit` as only a source of algorithms, ADR-ECO-009 replaces it: `agent-memory-kit` owns shared durable memory behind `MemoryPort`; the Kit keeps lifecycle state, task journals, evidence and governance records and decides when memory is used; Nexum consumes memory through an adapter. `packages/memory` was never created.

**Date:** 2026-12-08
**Question:** Which SQLite driver backs the derived FTS5 index in `packages/memory` (ADR-0031 §2, §10), on the approved floor of Node `>=22`?
**Answer:** Not decided. `better-sqlite3` 13.2.0 is the candidate. It passed the full DR-1 matrix (§2.1). It is not pinned and not added to any `package.json`, because the pin needs a separate dependency approval.

## 1. Method

- Script: `docs/implementation/shared-memory/spike/fts5-driver-bench.mjs` (committed for reproduction).
- Workload: 10,000 synthetic memory rows (`id`, `scope`, `title`, `content`, `tags`) inserted in one transaction into an FTS5 virtual table with WAL. Then 1,000 scope-filtered `MATCH … ORDER BY bm25()` queries, each returning up to 10 rows per scope. The PRNG is seeded, so every run sees the same data.
- Checks per run: row count equals the input count. Hit totals must match across drivers and Node versions.
- Drivers: `better-sqlite3` 13.2.0 (`engines.node` `>=22`) and built-in `node:sqlite`.
- Local runtimes: Node 22.23.5 (`/opt/node22`) and Node 24.22.3 (`/opt/node24`), on Linux (Ubuntu 24.04, x86_64). Each run used a fresh index file.
- CI runtimes: the manual workflow `.github/workflows/driver-spike.yml` runs the same script on GitHub-hosted runners: `ubuntu-26.04`, `macos-26-arm64` and `windows-2025-vs2026`, each on Node 22 and 24. The workflow passes `2>/dev/null`, so the `node:sqlite` warning does not appear in the CI logs. The warning result in §2 comes from the local runs.

Command: `node fts5-driver-bench.mjs <better-sqlite3|node:sqlite> 10000 <workdir>`. `better-sqlite3` needs its install directory on the module path.

## 2. Results

| Driver         | Node    | SQLite  | Insert | Query p50 | Query p95 | Hits   | Index bytes | Notes                                                    |
| -------------- | ------- | ------- | ------ | --------- | --------- | ------ | ----------- | -------------------------------------------------------- |
| better-sqlite3 | 22.23.5 | 3.54.1  | 103 ms | 0.78 ms   | 1.35 ms   | 10,000 | 7,479,296   | No warning                                               |
| node:sqlite    | 22.23.5 | bundled | 106 ms | 1.30 ms   | 1.91 ms   | 10,000 | 7,479,296   | `ExperimentalWarning: SQLite is an experimental feature` |
| better-sqlite3 | 24.22.3 | 3.54.1  | 104 ms | 0.84 ms   | 1.34 ms   | 10,000 | 7,479,296   | No warning                                               |
| node:sqlite    | 24.22.3 | bundled | 111 ms | 1.31 ms   | 1.58 ms   | 10,000 | 7,479,296   | Same `ExperimentalWarning`                               |

All four local runs passed the count check. Both drivers and both Node versions produced the same hit total and the same index size, so the outputs agree.

### 2.1 CI matrix (DR-1)

Run [`48012021820`](https://github.com/shubhamtaywade82/agentic-sdlc-kit/actions/runs/48012021820) on `ccr-2f2daef6-ydd4g8` at `1d35e24`. Six jobs, all `success`. All twelve driver results passed the count check, with 10,000 hits and 7,479,296 index bytes in every cell.

| Runner              | Node    | better-sqlite3 insert | p50     | p95     | node:sqlite insert | p50     | p95     |
| ------------------- | ------- | --------------------- | ------- | ------- | ------------------ | ------- | ------- |
| macos-26-arm64      | 22.23.5 | 106 ms                | 0.77 ms | 1.90 ms | 109 ms             | 1.05 ms | 3.10 ms |
| macos-26-arm64      | 24.22.3 | 145 ms                | 1.76 ms | 3.39 ms | 180 ms             | 2.11 ms | 4.69 ms |
| ubuntu-26.04        | 22.23.5 | 114 ms                | 0.91 ms | 1.03 ms | 104 ms             | 1.21 ms | 1.30 ms |
| ubuntu-26.04        | 24.22.3 | 119 ms                | 0.47 ms | 0.65 ms | 103 ms             | 0.70 ms | 0.76 ms |
| windows-2025-vs2026 | 22.23.5 | 215 ms                | 0.94 ms | 1.25 ms | 164 ms             | 1.64 ms | 1.94 ms |
| windows-2025-vs2026 | 24.22.3 | 136 ms                | 0.76 ms | 0.86 ms | 130 ms             | 1.43 ms | 1.68 ms |

Install of `better-sqlite3@13.2.0` took 0.5 to 1 s on every runner. That is too fast for a source compile, so the runners most likely used a prebuilt binary. The log does not show this directly.

## 3. Reading the results

- **FTS5 works on both drivers and both Node versions.** It is the default ranking in ADR-0031 §6, so this is the requirement that matters most.
- **better-sqlite3 has the lower query latency in all six CI cells**, for both p50 and p95. At 10k rows, every p95 is under 5 ms. Insert times are close and mixed: `node:sqlite` is faster in four cells, and `better-sqlite3` in two. The latency gap is consistent, but it is not decisive for the retrieval budget.
- **FTS5 works on all three operating systems and both Node versions.** The hit totals and index sizes agree across all twelve CI cells.
- **`node:sqlite` prints an `ExperimentalWarning` on every run, on both Node versions.** ADR-0031 §10 forbids it in production, and this output confirms the reason.

## 4. Not verified (blocks the pin)

- **macOS on Intel.** Not run. The CI macOS runner is arm64 only.
- **Prebuilt or source install.** The CI logs show no compile step, but npm does not print one on success, so this is inferred from install time.
- **Scale beyond 10k rows, concurrent writers across processes, crash recovery, and network filesystems.** Not measured.
- **Single run per cell.** The CI matrix has one run per cell. The macOS p95 values, which range from 1.9 to 4.7 ms, show that variance is real. Repeated runs are needed before any latency claim is relied on.

## 5. Decision status

- The driver is a candidate. Nothing is pinned, and `package.json` is unchanged.
- The DR-1 matrix is complete: Ubuntu, macOS (arm64) and Windows, on Node 22 and 24. All six jobs passed.
- Next: ask for dependency approval to pin `better-sqlite3` 13.2.0 in `packages/memory`. The §4 limits apply to that pin. Scale, concurrency and crash-recovery evidence is still needed before M2 relies on the driver.
