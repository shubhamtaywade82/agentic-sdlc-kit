# SMP-001 — Fresh baseline audit

> **Superseded in part by ADR-ECO-009 (2026-12-16).** Kept as history. Where this document describes the Kit's `packages/memory` as the memory authority, or `agent-memory-kit` as only a source of algorithms, ADR-ECO-009 replaces it: `agent-memory-kit` owns shared durable memory behind `MemoryPort`; the Kit keeps lifecycle state, task journals, evidence and governance records and decides when memory is used; Nexum consumes memory through an adapter. `packages/memory` was never created.

**Task:** SMP-001 (Fresh baseline audit) · **Milestone:** M0 (architecture freeze) · **Date:** 2026-12-08
**Result:** Done. Evidence recorded below. No product code was changed.
**Companion files:** `parity-matrix.json` (SMP-002), `PROGRESS.md` (ledger).

## 1. Direct decision

The Kit has a working CLSE core: a validated canonical store, a hash-chained graduation journal, an enforced hold-out gate, a strict learning-event ledger, and a 23-tool MCP registry. It has no Shared Memory Platform. Nothing in it captures observations, stores sessions, searches by FTS, or injects memory at session start.

Four existing behaviors are defects and should be fixed before M1 builds on them (D1–D4, section 5). One is a help-routing bug (D5). One is a functional gap: the fast learning loop has no product producer (D6). None requires a rewrite.

M0 cannot close yet. Its gate requires accepted ADRs and an approved import direction, and several plan premises are wrong (section 6). Section 7 lists the decisions needed. Nothing in M1 should start until they are made.

## 2. Baseline identity

| Item                      | Value                                                                             |
| ------------------------- | --------------------------------------------------------------------------------- |
| Repository                | `shubhamtaywade82/agentic-sdlc-kit`                                               |
| Audited branch            | `ccr-2f2daef6-ydd4g8` (designated dev branch)                                     |
| `main`                    | Same commit as the dev branch (`git diff main HEAD` is empty)                     |
| Commit SHA                | `77db5617d89bf6b1748738be92661166a5c77812`                                        |
| HEAD subject              | `docs(architecture): global agentic development environment specification (#198)` |
| Working tree before audit | Clean                                                                             |
| Toolchain                 | Node `v22.23.5`, pnpm `12.21.0`, npm `10.9.9`                                     |
| Plan's assumed Node floor | `>=20.11` (see §6, P1). Actual floor: `>=22`                                      |

## 3. Baseline verification (executed locally)

| Command                          | Exit | Result                                                                              |
| -------------------------------- | ---- | ----------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` | 0    | Lockfile unchanged                                                                  |
| `pnpm run verify`                | 0    | Architecture check, milestone table, build, lint, typecheck, test, tooling all pass |

Stage detail from `pnpm run verify`:

- `check:architecture`: `check-architecture: OK — all invariants hold`
- `milestones:check`: `milestone table OK (28 milestones)`
- `test:tooling`: 97 pass, 0 fail
- Unit and contract tests (Vitest 5.1.2), per package:

| Package                        | Files                | Passed    | Skipped |
| ------------------------------ | -------------------- | --------- | ------- |
| `packages/contracts`           | 27                   | 370       | 0       |
| `packages/cli`                 | 76 (+1 skipped file) | 650       | 3       |
| `packages/core`                | 91                   | 940       | 1       |
| `packages/claude-code-adapter` | 4                    | 23        | 0       |
| `packages/testing`             | 5                    | 34        | 0       |
| `packages/mod-sdk`             | 3                    | 22        | 0       |
| `plugins/secret-guard`         | 8                    | 161       | 0       |
| `plugins/sdlc-guard`           | 4                    | 96        | 0       |
| `plugins/model-router`         | 4                    | 40        | 0       |
| `plugins/run-observer`         | 3                    | 20        | 0       |
| **Total**                      | **226**              | **2,356** | **4**   |

Logs: `/tmp/claude-0/s/098862877823/scratchpad/verify.log` (session scratch; not committed).

## 4. Current state of memory, CLSE, knowledge, MCP and host surfaces

Status tags: `implemented`, `partial`, `missing`, `conflicting`.

### 4.1 Memory and CLSE

| #   | Capability                                                                                       | Tag         | Evidence                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Legacy `MemoryEntry` contract (unversioned)                                                      | implemented | `packages/contracts/src/learning/memory.ts`                                                                                                                                    |
| 2   | Legacy `MemoryStore` load and save                                                               | partial     | Writes `.ai-kit/state/memory.json`. On load, any error returns 0 (D2). No schema validation. `memory-store.ts:98-111`                                                          |
| 3   | Canonical `EngineeringMemoryEntry` (v1, strict, validated on read and write)                     | implemented | `packages/contracts/src/learning/engineering-memory.ts`; `packages/core/src/learning/engineering-store.ts`                                                                     |
| 4   | Canonical scopes                                                                                 | partial     | `project \| organization \| global` only. `session` and `user` missing (`engineering-memory.ts:19`)                                                                            |
| 5   | Legacy → canonical migration (`kit learning migrate-memory`)                                     | conflicting | Idempotent by ID and reports lossy fields. No dry-run (D1). Writes literal `scopeId: 'project'` (D4). `memory-migration.ts:28-29`                                              |
| 6   | `kit memory` (default)                                                                           | partial     | Reads legacy store only. Prints a misleading "no entries" message on corruption (D2)                                                                                           |
| 7   | `kit memory --engineering` (read-only canonical view with graduation state and bench evidence)   | implemented | `packages/cli/src/commands/memory-engineering.ts`; probe T3                                                                                                                    |
| 8   | `LearningEvent` strict ledger (no free-text fields, per ADR-0026)                                | implemented | `learning-event.ts` (strict); `learning-events.ts` (append-only JSONL, corrupt line is an error)                                                                               |
| 9   | Producers of `LearningEvent`                                                                     | implemented | `kit verify` via `learningEventFromReport` (`verify.ts:94-96`); `kit learning record`; `kit_learning_record` tool                                                              |
| 10  | Graduation gate: hold-out delta, `minHoldoutRuns` 100, `maxCostDeltaPct` 10, terminal retirement | implemented | `graduation.ts:21-25`, `:125`, `:140`. ADR-0030 status is still Proposed                                                                                                       |
| 11  | Hash-chained memory journal, chain `engineering-memory`                                          | implemented | `graduation-store.ts:22` (`MEMORY_JOURNAL_CHAIN`). Separate from feature-run journal chains                                                                                    |
| 12  | Candidate TTL expiry                                                                             | implemented | `candidates.ts:39`, `:67`                                                                                                                                                      |
| 13  | `ExperienceCollector` (fast-loop input)                                                          | partial     | `record()` has no non-test caller. Only `evolve.ts:36-37` constructs and loads it (D6)                                                                                         |
| 14  | `ExperienceEpisode` contract                                                                     | partial     | Contract only. No producer, no store (`experience-episode.ts`)                                                                                                                 |
| 15  | `kit evolve` (slow loop)                                                                         | partial     | Consumes `experiences.json`, which no product path writes. Reports "no experience records" in normal use (D6). Writes legacy `memory.json` under `.ai-kit` (`evolve.ts:54-65`) |
| 16  | Keyword search over memory                                                                       | partial     | Case-insensitive substring match, no index, no BM25 (`memory-store.ts:49-57`; `memory-engineering.ts:38-46`)                                                                   |
| 17  | Vector or semantic search                                                                        | missing     | ADR-0025:42-43 says "Embeddings are out of scope"                                                                                                                              |
| 18  | Advisory-only memory (never a rule or gate)                                                      | partial     | Stated in ADR-0025 and plan. No retrieval-to-context path exists, so nothing is enforced yet                                                                                   |

### 4.2 Knowledge sharing (ADR-0027)

| #   | Capability                                            | Tag         | Evidence                                                                                                                                         |
| --- | ----------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 19  | Dry-run export of eligible graduated entries          | implemented | Probe: `kit knowledge export --dry-run --namespace tooling` → "Scanned 1 memory entry: 0 exportable, 1 kept local, 0 refused by the secret scan" |
| 20  | Bundle export and namespace import                    | implemented | `packages/core/src/knowledge/{export,bundle,namespace-store}.ts`; `knowledge.ts:3-6`                                                             |
| 21  | Secret scan gate on export                            | implemented | `packages/core/src/knowledge/gate.ts` (`scanEntry`); detector in `packages/core/src/secret-guard/`                                               |
| 22  | Subscriptions, remote transport, `kit knowledge sync` | missing     | `knowledge.ts:102`: "there is no transport (ADR-0027)". ADR-0027 status: Proposed (amended)                                                      |

### 4.3 MCP, CLI and hosts

| #   | Capability                                                                | Tag         | Evidence                                                                                                                                 |
| --- | ------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 23  | MCP server on SDK v2 stdio, one registry                                  | implemented | Live `tools/list`: 23 tools, server `agentic-sdlc-kit` 1.18.0. `AGENT_TOOL_NAMES` at `packages/contracts/src/agent-tools/index.ts:13-25` |
| 24  | Memory tools in the MCP registry (0 of 8 planned)                         | missing     | Live probe: 0 memory-named tools                                                                                                         |
| 25  | Code intelligence `kit_code_*` (10 tools)                                 | implemented | `AGENT_TOOL_NAMES`                                                                                                                       |
| 26  | External-MCP broker (`kit_external_list`, `kit_external_call`)            | implemented | `packages/cli/src/application/external-mcp/`; SDK import boundary in `scripts/sdk-boundary.ts` (ADR-0029)                                |
| 27  | Smart search, outline and unfold wrappers                                 | missing     | Provider exists (rows 25); the `smart_*` wrappers do not                                                                                 |
| 28  | CLI surface: 35 commands                                                  | implemented | `kit help` lists 35, matching AGENTS.md §1                                                                                               |
| 29  | Per-command `--help`                                                      | conflicting | Dispatcher intercepts `--help`. `kit memory --help` prints the global help (D5)                                                          |
| 30  | Host registry: `claude-code`, `codex`, `cursor`, `agy`, `gemini`, `aider` | partial     | `packages/core/src/host-instructions/targets.ts:16`. Install writes standing instructions and MCP entries only                           |
| 31  | Host capture hooks                                                        | partial     | Only `run-observer` (Claude Code plugin) captures, and only five events (`capabilities.json`)                                            |
| 32  | `run-observer` durability                                                 | missing     | In memory, bounded to 100 runs (`trace-store.ts:20-52`). README `:33-34` and `:52`: "nothing survives the session"                       |
| 33  | Spool, queue, worker                                                      | missing     | None in the repo                                                                                                                         |

### 4.4 State, ignore rules, storage, UI

| #   | Capability                                  | Tag         | Evidence                                                                                                                                                                                                        |
| --- | ------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 34  | `kitStateRoot` honoring `KIT_STATE_DIR`     | partial     | Honored by engineering store, learning events, run state. Not honored by legacy memory (`memory-store.ts:82`), experiences (`experience-collector.ts:99`), or `learning.ts:101-102`. Conflicting by design (D3) |
| 35  | Ignore rules in the Kit's own repo          | partial     | `.gitignore` covers `.ai-kit/state/`, `.ai-kit/journal/`, `.ai-kit/reports/`, not `.ai-kit/` as a whole                                                                                                         |
| 36  | Ignore rules in target repos                | missing     | Install writes only `.ai-kit/state/.gitkeep` (`install.ts:74`). `attach` manages `.git/info/exclude` only (`attach-exclude.ts`)                                                                                 |
| 37  | SQLite, FTS5, vector or pgvector dependency | missing     | No such dependency in any `package.json` in the workspace                                                                                                                                                       |
| 38  | `<private>` tag handling                    | missing     | No match in `packages/` or `plugins/`                                                                                                                                                                           |
| 39  | Secret detection and redaction              | implemented | `packages/core/src/secret-guard/{detector,scanner,redactor}.ts`. Not wired to any capture path, since none exists                                                                                               |
| 40  | Memory viewer, My Work, settings UI         | missing     | `packages/cockpit` and `packages/workflow-ui` headers: "Implementation status: scaffold"                                                                                                                        |
| 41  | `kit doctor` memory checks                  | missing     | `doctor.ts` has no memory, learning or knowledge check                                                                                                                                                          |

## 5. Defects reproduced in the baseline

Each was reproduced in a throwaway project under the session scratchpad (`probe-a`), not in the repo. Commands use the built CLI at `packages/cli/dist/index.js`.

| ID     | Severity              | Behavior                                                                                         | Reproduction                                                                                        | Source                                                                                       | RED test to add first                                                                                                                                                                          |
| ------ | --------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **D1** | High (unsafe write)   | `kit learning migrate-memory --dry-run` ignores the flag and writes `engineering-memory.json`    | Probe T2: output "migrated 1 of 1 legacy entry", file created                                       | `packages/cli/src/commands/learning.ts` `migrateMemory` (no dry-run branch)                  | Spawn CLI with `--dry-run`. Assert no canonical file is created and output says "would migrate"                                                                                                |
| **D2** | High (silent loss)    | A corrupt legacy `memory.json` is reported as "no memory entries found", exit 0                  | Probe T4: `{not json` → "no memory entries found"                                                   | `memory-store.ts:108-110`: `catch { return 0; }`                                             | Corrupt JSON and schema-invalid entry must each exit non-zero and name the file. This contradicts the `learning-events.ts` header, which says a bad line "is an error, never silently skipped" |
| **D3** | Medium (state split)  | With `KIT_STATE_DIR` set, canonical data goes to the override and legacy data stays in `.ai-kit` | Probe T5: canonical file under `kitstate-probe/probe-a-49de86de/state/`; legacy read from `.ai-kit` | `memory-store.ts:82`, `experience-collector.ts:99`, `learning.ts:101-102`, `evolve.ts:36-37` | Blocked on DR-3. Then: all memory paths resolve through `kitStateRoot` with a read fallback                                                                                                    |
| **D4** | Medium (identity)     | Migrated entries get `scopeId: "project"` (a literal), so no repository identity is recorded     | Probe T6                                                                                            | `memory-migration.ts:29`                                                                     | Migration receives `projectId`. Blocked on DR-4 (contract change)                                                                                                                              |
| **D5** | Low (UX)              | `--help` on `memory`, `learning` and `knowledge` prints the global help                          | `kit memory --help`                                                                                 | Dispatcher                                                                                   | `kit <cmd> --help` prints that command's help                                                                                                                                                  |
| **D6** | High (functional gap) | The fast loop has no product producer. `kit evolve` cannot distill anything from normal use      | `grep` finds no non-test caller of `ExperienceCollector.record()`                                   | `evolve.ts:36-37`; `experience-collector.ts:67`                                              | Not a regression. Decision needed on which workflow should record experiences (see DR-10)                                                                                                      |

D1, D2 and D4 break existing acceptance criteria in SMP-016 ("dry-run capable"; "no duplicates on rerun"; "stable IDs and provenance"). These are fixes to existing behavior, so they go through their own RED→GREEN commit, not into M0.

**Resolution (after the M0 audit, on the user's approval of D1 and D2):** D1 is fixed in `b2fa410`. D2 is fixed in `f74dd7e`, which also closes the same swallow in `ExperienceCollector.loadFromDisk`. That swallow was not in the table above and was found while fixing D2. D3, D4, D5 and D6 remain open. Evidence is in `PROGRESS.md`.

## 6. Conflicts between documents, code and the plan

| ID     | Claim                                                                                                             | Reality                                                                                                                                                                                                | Action                                                                                     |
| ------ | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| **C1** | Node floor is `>=20.11` (plan §3.3; AGENTS.md §1)                                                                 | Root `package.json` `engines.node` is `>=22`. CONTRIBUTING says 22+. CI matrix is Node **22 and 24** on **ubuntu and macos** (`ci.yml:36-38`). The `ci.yml:9` comment still says "Node 20 and Node 22" | Correct the plan and AGENTS.md. Set the SQLite driver decision against Node 22/24 (DR-1)   |
| **C2** | AGENTS.md: TypeScript `~5.9`, Vitest `2.1`                                                                        | `package.json`: TypeScript `^6.0.3`, Vitest `^5.1.2`. Runtime is Vitest 5.1.2                                                                                                                          | Documentation drift. Fix AGENTS.md                                                         |
| **C3** | ADR-0025, 0026, 0030 are Proposed                                                                                 | Implemented: engineering store, migration, graduation gate, hash chain, lifecycle                                                                                                                      | SMP-003 reconciliation. Status must match code                                             |
| **C4** | `run-observer` package description says "persist run reports" (`plugins/run-observer/.claude-plugin/plugin.json`) | README says the store is in-memory and "nothing survives the session"                                                                                                                                  | Fix the manifest description                                                               |
| **C5** | ADR-0025: retrieval deterministic, embeddings out of scope                                                        | Plan requires optional embeddings for parity                                                                                                                                                           | ADR amendment required (DR-2). This is a maintainer decision, not an implementation choice |
| **C6** | ADR-0029 Proposed, with listed implemented parts                                                                  | Consistent with code                                                                                                                                                                                   | None                                                                                       |
| **C7** | Plan says "reuse `core/secret-guard`"                                                                             | Path exists and is accurate. An earlier check in this session wrongly reported it missing                                                                                                              | None. Verified                                                                             |

## 7. Corrections to the plan (for SMP-003 and SMP-004)

| ID  | Plan statement                                                                      | Finding                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P1  | Kit supports Node `>=20.11`                                                         | Wrong. Floor is 22. Windows is not in the CI matrix, but SMP-072 requires a Windows matrix                                                                                                 |
| P2  | Package list in §1.2                                                                | Incomplete. Omits `cockpit`, `workflow-ui`, `sdlc-bridge`, `preset-resolver`, `external-mod-adapters`, and `mods/*`. These are scaffolds or adapters the memory work must not collide with |
| P3  | SMP-016 "use the existing migration path"                                           | The path has D1, D2 and D4                                                                                                                                                                 |
| P4  | `ExperienceCollector` and `ExperienceEpisode` described as existing learning inputs | They exist but have no producer (D6). The plan should say so, or the fast loop will be assumed to work                                                                                     |
| P5  | `node:sqlite` implied as an option                                                  | The prototype uses it (`engines.node >=22.16`, experimental warning). Plan §3.3 says not to depend on it without an ADR                                                                    |
| P6  | Plan lists Chroma and pgvector as vector options                                    | Neither is in the workspace. Both are new dependencies that need approval                                                                                                                  |

## 8. Prototype disposition inputs (for SMP-005)

- `/home/user/agent-memory-kit` git checkout contains only `README.md` (one commit, `ff997b3`). The v0.1 source is in the upload `c9388014-agent-memory-kit.zip`.
- That package declares `engines.node >=22.16.0` and imports `node:sqlite` (`src/storage/sqlite-store.ts:1`).
- Its schema: `sessions`, `observations`, `observations_fts` (FTS5 virtual table) with insert, update and delete triggers. It enables `foreign_keys`, WAL and `busy_timeout`.
- Modules worth porting, if the decisions allow: redaction (`src/core/redaction.ts`), token estimator, deterministic compressor (`src/providers/compressor.ts`). RRF is described in its README; its code is not yet reviewed.
- Not to port: a second `memory.db` (plan SMP-005 forbids it), the standalone MCP server, or the standalone hook installer.
- Extracted to session scratch only. Not executed. Not committed.

## 8a. Plan coverage check

Parity rows link to 52 of 75 SMP tasks. The other 23 are foundations or quality gates with no direct upstream feature (for example SMP-001–006, 011, 015, 018, 071–075). That is expected, but the M0 gate should confirm each one has a concrete owner.

## 9. Decisions required before M1

Each needs a maintainer answer. Recommendations are mine, based on the evidence above.

| ID        | Decision                                   | Options                                                                                                                                                                                                                             | Recommendation                                                                                                                                                                                             | Unblocks                |
| --------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| **DR-1**  | Node floor and SQLite driver               | (a) Keep Node `>=22`. Pick a pinned native driver after an SMP-004 spike on Node 22 and 24 × ubuntu and macos (add Windows). (b) `node:sqlite`                                                                                      | (a). Do not use `node:sqlite` as the production driver: it is experimental, and the plan forbids it without an ADR. Candidate to benchmark: `better-sqlite3`. Adding a native dependency requires approval | SMP-004, SMP-012        |
| **DR-2**  | Embeddings and ADR-0025                    | (a) Amend ADR-0025 to allow opt-in embeddings, FTS-only by default. (b) Defer SMP-039/040/042 to after M3. (c) Drop vector parity                                                                                                   | (a), with FTS-only as default. Write the amendment before SMP-039                                                                                                                                          | SMP-003, SMP-039        |
| **DR-3**  | State root for legacy and experience files | (a) Route all memory paths through `kitStateRoot`, with a one-release read fallback to `.ai-kit`, and migration tests. (b) Keep the split and document it                                                                           | (a)                                                                                                                                                                                                        | D3, SMP-017             |
| **DR-4**  | Canonical authority and project identity   | (a) Keep `EngineeringMemoryEntry` canonical (ADR-0025). Add an additive `projectId` through a `schemaVersion` bump with a migration, per CONTRIBUTING. (b) Keep `scopeId` as is                                                     | (a)                                                                                                                                                                                                        | D4, SMP-007, SMP-011    |
| **DR-5**  | Package boundary                           | (a) New `packages/memory` importing only `contracts`. Add `memory` to the CLI allow-list in `scripts/check-architecture.ts` via ADR. Plugins stay out of memory; capture goes through the CLI adapter. (b) Put the engine in `core` | (a). `core` must stay runtime-independent, and SQLite is not. Checker change needs ADR                                                                                                                     | SMP-004                 |
| **DR-6**  | Worker model and Bun                       | (a) Node-managed per-project worker on loopback, with a durable spool fallback. No Bun. (b) Per-user worker                                                                                                                         | (a). Confirm no Bun (PAR-045)                                                                                                                                                                              | SMP-025                 |
| **DR-7**  | Media default and retention semantics      | Upstream keeps screenshots on by default. Plan requires opt-in. `observationsDays: 0` is ambiguous                                                                                                                                  | Opt-in media. Define `0` explicitly (retain until deleted) and test it                                                                                                                                     | SMP-063, SMP-060        |
| **DR-8**  | Host scope for M2                          | Kit has six host IDs. Upstream lists more, including OpenClaw Gateway and Grok Bot, which have no Kit ID or plan task                                                                                                               | M2 capture: `claude-code` first. `codex` and `cursor` only if their hook surface is verified. `agy`, `gemini`, `aider` recall-only until verified. OpenClaw and Grok Bot out of scope                      | SMP-021–023             |
| **DR-9**  | Exact prompt capture                       | Plan §13 lists it as a decision                                                                                                                                                                                                     | Off by default. Per-project opt-in with retention                                                                                                                                                          | SMP-009, SMP-058        |
| **DR-10** | Which workflow records experiences (D6)    | (a) `kit feature` and `kit fix` record `ExperienceRecord` on completion. (b) Leave the fast loop unwired and state so                                                                                                               | (a), in its own task outside M0                                                                                                                                                                            | SMP-016 input, ADR-0017 |

## 10. Reproduce these results

```bash
cd /home/user/agentic-sdlc-kit
git rev-parse HEAD                        # 77db5617d89bf6b1748738be92661166a5c77812
pnpm install --frozen-lockfile
pnpm run verify
node packages/cli/dist/index.js mcp      # then send initialize + tools/list over stdin
```

Probe for D1 and D2 (run in a scratch directory, never in the repo):

```bash
mkdir -p /tmp/probe/.ai-kit/state && cd /tmp/probe && git init -q .
echo '{not json' > .ai-kit/state/memory.json
node /home/user/agentic-sdlc-kit/packages/cli/dist/index.js memory --list    # D2: reports "no memory entries", exit 0
echo '{"schemaVersion":1,"entries":[]}' > .ai-kit/state/memory.json
node /home/user/agentic-sdlc-kit/packages/cli/dist/index.js learning migrate-memory --dry-run
ls .ai-kit/state/engineering-memory.json   # D1: exists after a dry run
```

## 11. What this task did not do

- No product code changed. No dependency added. `pnpm-lock.yaml` unchanged.
- No ADR accepted or edited. ADR statuses in §4 and §6 are measured, not changed.
- `docs/implementation/shared-memory/tasks.json` left as delivered. Task status lives in `PROGRESS.md`.
- No pull request. No push except to the designated dev branch.
- Upstream was read from public raw URLs at `main`. No authenticated API was called.
