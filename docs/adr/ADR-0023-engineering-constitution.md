# ADR-0023: Engineering Constitution — one rule model, ratcheted enforcement

Status: Proposed
Date: 2026-11-28
Related issues: #46 (benchmarks), #47 (learning graduation), #50 (shared memory)
Related ADRs: ADR-0004, ADR-0009, ADR-0016, ADR-0017, ADR-0022

## Context

The kit enforces workflow (TDD evidence, ADR discipline) but not a
project's own engineering standards. Rules today live in four unconnected
places:

| Mechanism                       | Location                                                       | Governs                            |
| ------------------------------- | -------------------------------------------------------------- | ---------------------------------- |
| Hardcoded import allow-lists    | `scripts/check-architecture.ts` (`PACKAGES`)                   | This repo's structure only         |
| Pattern catalog                 | `contracts/src/patterns/pattern.ts`                            | Design guidance, not enforced      |
| Runtime-guard `PolicyPack`      | `contracts/src/runtime-guard/policy-schema.ts`                 | What the agent may _do_            |
| Stack manifest `policies`       | `contracts/src/stack-pack/manifest.ts` (`string[]`)            | Opaque references nothing reads    |

Learning is also disconnected: `NextAction.advisoryLessons` is hardcoded to
`[]` (`core/src/workflows/next-action.ts`), `ExperienceCollector` has no
workflow call site (only `cli/src/commands/evolve.ts`), `MemoryStore.search`
is a substring match, and two overlapping memory models exist
(`MemoryEntry`, `EngineeringMemoryEntry`). `kit verify` runs only the
commands in `project.yml`.

For client adoption the kit must learn a project's real conventions, store
them as reviewable artifacts, and enforce them — without a day-one wall of
false positives.

## Decision

### 1. One artifact-rule model: `EngineeringRule`

`contracts/src/constitution/rule.ts` defines `EngineeringRule` (what code
may look like). It is deliberately **separate from `PolicyPack`**
(what the agent may do): merging them would blur artifact rules with
action authorization and endanger ADR-0009's terminal-deny invariant.
`check-architecture.ts` rules, stack-pack `policies`, and pattern
enforcement migrate onto this model over time; patterns link via
`patternId`.

### 2. Invariants, enforced by the schema

- **Blocking needs a deterministic check.** `mode: blocking` with
  `check.kind: guidance-only` is rejected. An LLM review can never block.
- **Lifecycle.** `proposed` rules may only be `off` or `shadow`. Only
  `active` rules may block. The contract carries no approval field: a
  commit cannot contain its own hash, so approval is recorded by Git
  (merged PR, CODEOWNERS, branch protection), not by the rule file.
- **Rule IDs** match `AREA-NAME-NNN` and are stable.
- Everything is schema-versioned like every other contract.

### 3. Rules are files; approval is a reviewed commit

Rules live in `.ai-kit/constitution/rules/*.yml` in the client repository.
Activation is a merged PR touching that path (CODEOWNERS and branch
protection apply). `kit rules explain <id>` resolves the introducing commit
from Git history. No bespoke approval UI, audit store, or `ratifiedIn`
field in v1.

### 4. Ratchet via baseline

A `Baseline` records violations that existed at adoption, keyed by
`fingerprint = sha256(ruleId + path + normalized matched snippet)` — not
line numbers, which change on unrelated edits. Each entry carries a `count`:
identical violations in one file share a fingerprint, so the ratchet
compares occurrence counts. A new copy beyond the baselined count fails the
gate even though its fingerprint is already known. Removing entries is
free; adding one or raising a count requires an explicit, committed
`kit rules baseline --accept`.

### 5. Delegate analysis; core orchestrates

Core never parses code. Each `check.kind` maps to one adapter:
`import-boundary` (built in), `ast-grep` (structural, multi-language),
`linter` (`tool` restricted to the registry `eslint | rubocop | ruff |
golangci-lint`), `command` (`commandId` resolved against the project's
existing verification configuration: executable, args, timeout). Rules
never carry argv; any extra argv key is stripped by the schema. A missing
or crashing adapter is an **error result**: blocking rules fail closed,
shadow rules report it. It is never a pass.

### 6. Scope hierarchy

Organization → project → module. A lower scope may only tighten an
organization rule (`isAtLeastAsStrict`); loosening is a reported conflict,
never silently resolved. Client knowledge never crosses projects without
an explicit export.

### 7. Learning proposes; humans ratify

Discovery v1 harvests _declared_ standards (linter configs, agent
instruction files, ADRs, CODEOWNERS, tsconfig paths, the current import
graph) into `proposed`/`shadow` rules. Statistically _detected_ rules
come later and always start `proposed`. CLSE writes `proposed` rules from
corrections and review feedback; graduation waits on #46/#47. PR-comment
mining is opt-in and local.

### 8. Host limits are stated, not hidden

A pre-write hook exists only where the host offers one (e.g. Claude Code
PreToolUse). For other hosts, `kit verify` and CI are the enforcement
boundary; docs must not claim otherwise.

## Implementation status (M1, this revision)

Implemented and tested:

- Contracts: `EngineeringRule` (lifecycle invariants, including deprecated and
  retired rules forced to `off`), `Baseline` (with `count`), `RuleResult` and
  the six outcomes, `rollupRuleGate`, and `VerificationReport.rules`.
- Core: strict loader (`loadRules`, fail-closed), file-scope resolver
  (`resolveRules`), ratchet (`applyRatchet`), fingerprints, baseline I/O,
  the `import-boundary` adapter, `evaluateConstitution`, `applyConstitution`,
  and `constitutionLessons` for `kit next` task actions.
- CLI: `kit rules list|resolve|evaluate|baseline [--accept]`; `kit verify`
  folds the constitution into its report as a `constitution` check.
- MCP: read-only `kit_rules_resolve` and `kit_rules_evaluate`.
- Dogfood: 20 rules generated from `scripts/check-architecture.ts`'s
  package list in `.ai-kit/constitution/rules/`. `check-architecture.ts`
  remains the gate.

Equivalence evidence:

- An oracle in `import-boundary.test.ts` mirrors the checker's per-file logic
  across 13 fixtures.
- On the repository, both gates pass.
- Four deliberately invalid imports (contracts→core, core→cli, a dist import,
  a plugin→core import) were flagged by both gates at the same files, and a
  testing import in a test file was allowed by both.

Known differences and limits:

- `test-*.ts` classification uses glob `*`; the checker uses `[a-z0-9-]`. A
  file such as `test-Foo.ts` is treated as a test by the rule and as
  production by the checker.
- The `.test.tsx` suffix is not a test file for either gate; this is kept
  deliberately.
- Import sites inside comments are flagged by both gates (shared limitation).
- Adapters for `ast-grep`, `linter` and `command` are not implemented. A
  blocking rule of those kinds reports `adapter-unavailable` and blocks the
  gate, by design.
- `kit onboard --dry-run`: reads declared standards (agent instructions,
  ESLint/Prettier/RuboCop/golangci/tsconfig options, CODEOWNERS presence, ADR
  titles) and reports them as proposed candidates with source references.
  It is read-only: the report's `filesWritten` is the literal 0, a test
  snapshots the tree before and after, and symlinks and oversized files are
  not read. JS/TS configs are reported as not parsed, never executed.
- `kit onboard` (write mode): adds one `proposed` rule per declared candidate
  under `.ai-kit/constitution/rules/`, with `mode: off` and a `guidance-only`
  check, so nothing is enforced until a person changes the mode. Each rule
  records `origin` (candidate id, path, line). Writes are additive: a re-run
  reuses existing ids, never overwrites a rule file or an existing baseline,
  and reports proposals whose candidate disappeared as stale. Every rule is
  validated and its YAML re-parsed before any file is written. The baseline is
  pinned to the git revision at HEAD, so the command requires a commit.
- Not implemented: the learning loop, organization scope, and the
  ratchet-down workflow beyond the stale count reported in `detail`.

## Sequencing

1. Dogfood: express `check-architecture.ts` as `import-boundary` rules;
   `kit verify` evaluates them. Done; see Implementation status.
2. `kit onboard`: harvests declared standards (`--dry-run` reports them) and
   writes proposed rules plus the baseline. Done.
3. `RuleResolver` feeding `kit next` / MCP (fills `advisoryLessons`).
4. `ast-grep` and `linter` adapters.
5. Learning loop (after #46/#47); reconcile the two memory models.
6. Org baselines, workspaces, more stack adapters.

## Honest limits

- Rules are only as good as their checks; `guidance-only` rules inform the
  agent but prove nothing.
- Git proves who merged a rule, not that the rule is right. Review quality
  depends on CODEOWNERS being set up in the client repository.
- Fingerprints break when the matched snippet is reformatted; the
  normalizer must be conservative and is a tested adapter concern.
- Declared-standards discovery misses conventions nobody wrote down.
- This ADR adds a contract only; no resolver, adapter, CLI command, or
  verify integration exists yet.
- Dry-run semantics: `kit onboard --dry-run` must write nothing; `kit
  onboard` writes proposed rules and the baseline under `.ai-kit/`. Not yet
  implemented.

## Alternatives considered

- **New "Project Intelligence Engine" with ~10 entities**: rejected —
  adds a fifth rule system. Start with `EngineeringRule` + `Baseline`;
  exceptions are `scope.exclude`/suppressions, proposals are
  `status: proposed`.
- **Custom tree-sitter query engine in core**: rejected — ast-grep and
  existing linters already do this; core stays language-agnostic.
- **Merge into `PolicyPack`**: rejected (see Decision 1).
- **LLM-judged blocking**: rejected (Decision 2).
- **Inferred rules enabled on onboarding**: rejected — false positives
  on day one destroy trust.
- **Arbitrary `argv` in command checks**: rejected — a rule would become an
  execution path into client verification. Registered `commandId` instead.
- **`ratifiedIn` git sha in the rule file**: rejected — self-referential;
  the commit cannot contain its own hash. Git history is the record.
- **Set-based baseline (fingerprint only)**: rejected — a duplicate
  violation in the same file would be silently accepted.
- **A fifth rule system / custom approval service / core AST engine /
  automatic promotion of learned rules**: rejected — each would recreate the
  fragmentation this ADR removes.

## Addendum (2026-11-28): reconciliation with the platform roadmap

- **Baseline format stays JSON.** The roadmap proposed
  `.ai-kit/constitution/baseline.yml`. The implementation writes
  `baseline.json`, which is tested and already pushed. Rules stay YAML. The
  roadmap text is superseded on this point.
- **Stack packs declare `ruleSets`, not `policies`.** `StackPackManifest`
  replaces the unread `policies: string[]` with typed rule set references.
  Relative paths only, with traversal rejected. A non-empty legacy `policies`
  is a validation error, so declared entries are never dropped silently.
- **Complete rejected alternatives** (roadmap Phase 0): no fifth rule system;
  no custom approval UI or service; no second hash-chained rule audit log (Git
  history and PR review are the audit trail); no core AST or Tree-sitter query
  engine; no LLM-only blocking; no automatic promotion or retirement of
  learned or project rules; no direct database access from agentic-mods
  (ADR-0024).
- **Boundary with `PolicyPack` is unchanged.** `PolicyPack` remains the
  action-authorization model (ADR-0009, ADR-0020). `EngineeringRule` governs
  artifacts. Neither reads the other's schema.
