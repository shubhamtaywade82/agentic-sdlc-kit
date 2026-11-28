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
- **Ratification.** `advisory` and `blocking` require `ratifiedIn` (a git
  sha). `proposed` rules may only be `off` or `shadow`. Only `active`
  rules may block.
- **Rule IDs** match `AREA-NAME-NNN` and are stable.
- Everything is schema-versioned like every other contract.

### 3. Rules are files; approval is a reviewed commit

Rules live in `.ai-kit/constitution/rules/*.yml` in the client repository.
Approval is a PR touching that path (CODEOWNERS applies); git history is
the audit trail. No bespoke approval UI or audit store in v1.

### 4. Ratchet via baseline

A `Baseline` records violations that existed at adoption, keyed by
`fingerprint = sha256(ruleId + path + normalized matched snippet)` — not
line numbers, which change on unrelated edits. Only violations absent
from the baseline can fail the gate. Removing entries is free; adding one
requires an explicit, committed `kit rules baseline --accept`.

### 5. Delegate analysis; core orchestrates

Core never parses code. Each `check.kind` maps to one adapter:
`import-boundary` (built in), `ast-grep` (structural, multi-language),
`linter` (the client's ESLint/RuboCop/Ruff/…), `command`. A missing or
crashing adapter is an **error result**: blocking rules fail closed,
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

## Sequencing

1. Dogfood: express `check-architecture.ts` as `import-boundary` rules;
   `kit verify` evaluates them (this change ships the contract + tests).
2. `kit onboard --dry-run` harvesting declared standards + baseline.
3. `RuleResolver` feeding `kit next` / MCP (fills `advisoryLessons`).
4. `ast-grep` and `linter` adapters.
5. Learning loop (after #46/#47); reconcile the two memory models.
6. Org baselines, workspaces, more stack adapters.

## Honest limits

- Ratified rules are only as good as their checks; `guidance-only` rules
  inform the agent but prove nothing.
- Fingerprints break when the matched snippet is reformatted; the
  normalizer must be conservative and is a tested adapter concern.
- Declared-standards discovery misses conventions nobody wrote down.
- This ADR adds a contract only; no resolver, adapter, CLI command, or
  verify integration exists yet.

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
