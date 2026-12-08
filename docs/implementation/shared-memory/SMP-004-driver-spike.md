# SMP-004: SQLite driver spike (DR-1)

**Date:** 2026-12-08
**Question:** Which SQLite driver backs the derived FTS5 index in `packages/memory` (ADR-0031 §2, §10), on the approved floor of Node `>=22`?
**Answer:** Not decided. `better-sqlite3` is the candidate. It is not pinned and not added to any `package.json`, because DR-1 requires cross-platform evidence and a separate dependency approval first.

## 1. Method

- Script: `docs/implementation/shared-memory/spike/fts5-driver-bench.mjs` (committed for reproduction).
- Workload: 10,000 synthetic memory rows (`id`, `scope`, `title`, `content`, `tags`) inserted in one transaction into an FTS5 virtual table with WAL. Then 1,000 scope-filtered `MATCH … ORDER BY bm25()` queries, each returning up to 10 rows per scope. The PRNG is seeded, so every run sees the same data.
- Checks per run: row count equals the input count. Hit totals must match across drivers and Node versions.
- Drivers: `better-sqlite3` 13.2.0 (`engines.node` `>=22`) and built-in `node:sqlite`.
- Runtimes: Node 22.23.5 (`/opt/node22`) and Node 24.22.3 (`/opt/node24`), on Linux (Ubuntu 24.04, x86_64). Each run used a fresh index file.

Command: `node fts5-driver-bench.mjs <better-sqlite3|node:sqlite> 10000 <workdir>`. `better-sqlite3` needs its install directory on the module path.

## 2. Results

| Driver         | Node    | SQLite  | Insert | Query p50 | Query p95 | Hits   | Index bytes | Notes                                                    |
| -------------- | ------- | ------- | ------ | --------- | --------- | ------ | ----------- | -------------------------------------------------------- |
| better-sqlite3 | 22.23.5 | 3.54.1  | 103 ms | 0.78 ms   | 1.35 ms   | 10,000 | 7,479,296   | No warning                                               |
| node:sqlite    | 22.23.5 | bundled | 106 ms | 1.30 ms   | 1.91 ms   | 10,000 | 7,479,296   | `ExperimentalWarning: SQLite is an experimental feature` |
| better-sqlite3 | 24.22.3 | 3.54.1  | 104 ms | 0.84 ms   | 1.34 ms   | 10,000 | 7,479,296   | No warning                                               |
| node:sqlite    | 24.22.3 | bundled | 111 ms | 1.31 ms   | 1.58 ms   | 10,000 | 7,479,296   | Same `ExperimentalWarning`                               |

All four runs passed the count check. Both drivers and both Node versions produced the same hit total and the same index size, so the outputs agree.

## 3. Reading the results

- **FTS5 works on both drivers and both Node versions.** It is the default ranking in ADR-0031 §6, so this is the requirement that matters most.
- **better-sqlite3 has the lower query latency** (about 0.8 ms p50, against about 1.3 ms for `node:sqlite`). At 10k rows, both are far below any retrieval budget the plan sets. The gap is not decisive on its own.
- **`node:sqlite` prints an `ExperimentalWarning` on every run, on both Node versions.** ADR-0031 §10 forbids it in production, and this output confirms the reason.

## 4. Not verified (blocks the pin)

- **macOS and Windows.** Not run. DR-1 requires them. Prebuilt binaries for `better-sqlite3` on those platforms are not confirmed, so the install path is unverified.
- **Node 22 and 24 on macOS and Windows.** Not run.
- **Scale beyond 10k rows, concurrent writers across processes, crash recovery, and network filesystems.** Not measured.
- **Single run per cell.** Variance across runs is not measured.

## 5. Decision status

- The driver is a candidate only. Nothing is pinned, and `package.json` is unchanged.
- The spike passes on Linux. DR-1 requires the full matrix before a pin, so it is not complete.
- Next: run `fts5-driver-bench.mjs` on macOS and Windows for Node 22 and 24, then ask for dependency approval for the pinned driver. A CI job that runs the script on that matrix needs your approval as well, because it changes CI.
