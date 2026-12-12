# ADR-0045: First-party stack packs and the generic code-intelligence command

Status: accepted (2026-12-12)
Related issues: ARCH-11 tail (audit §3), #46
Related ADRs: ADR-0023 (§4 ratchet, stack-pack addendum), ADR-ECO-006

## Context

The technology-neutrality ratchet (ADR-0023 §4, applied by
`scripts/check-tech-neutrality.ts`) guards `packages/core/src` and
`packages/cli/src`: a file may not grow technology references, and the
committed baseline only moves down, in the commit that removes the
references. Round 1 of ARCH-11 moved the code-intelligence provider
implementation into the CLI beside its only consumer, but one file kept
its technology in the command layer: `packages/cli/src/commands/rails.ts`
(56 references) — `kit rails setup` and `kit rails doctor`. Its helpers
are generic (atomic write, PATH lookup, envelope judgement, six doctor
checks); what is Rails-specific is four pieces of knowledge: the provider
id and MCP server id, the health tool name and the envelope contract
version it was tested against, the detection marker (`config/routes.rb`),
and the recommended profile policy (`failOpen`, `requireFreshRevision`).

Meanwhile the stack-pack migration has a loader with no production
consumer: `core/src/packs/` (admit → `loadPackSet` → `resolvePacks`) is
pure, tested, and exported nowhere; `core/src/stacks/stack-pack.ts` still
hardcodes six legacy `BuiltinStackDefinition`s and names the plan in its
own header — "first-party packs in `packs/` load through the same loader
as external packs". The `StackPackManifest` contract already has the seam:
a `codeIntelligence` contribution with a `provider` id.

## Decision

### 1. First-party packs live in `packages/cli/packs/`, shipped as package data

A first-party pack is a directory `packages/cli/packs/<id>/pack.yml` that
obeys the same `StackPackManifest` contract as any external pack, read at
runtime through the same `loadPackDirectory` path. The directory sits
inside the CLI package (not the repository root) for one reason: the
published CLI must carry its packs, and `../../packs` resolves identically
from `src/commands` (dev, tsx) and `dist/commands` (installed, npm) —
`packages/cli/packs` in both cases. No build-time copy step; the npm
`files` list gains `"packs"`.

### 2. The manifest's `codeIntelligence` contribution carries the provider contract

The contribution grows explicit fields, all additive and
schema-version-compatible (v1 stays):

- `serverId` (required): the external-MCP server the provider is reached
  through.
- `failOpen`, `requireFreshRevision` (optional, default true): the policy
  the command writes into `project.yml`, so the recommended policy is
  reviewable pack data, not command code.
- `health` (optional): `{ tool, schemaVersion, okStatus, label }` — the
  tool the doctor calls, the envelope contract version this kit was tested
  against, the status string that means reachable, and the display label
  for the runtime behind the provider. A pack without `health` contributes
  code intelligence but has no doctor health check to run.

These are exactly the facts `rails.ts` hardcoded. The doctor's envelope
judgement becomes data-driven: parse JSON, compare `schemaVersion` to the
declared contract, compare `data.provider.status` to `okStatus`, render
`label` and any provider error. The strict-schema rules of the manifest
(unknown keys refuse the load) apply unchanged.

The **profile** side widens with it: `codeIntelligence.provider` in
`project.yml` was a two-value enum (`none | rails-flow-explorer`); it is
now any kebab-case id, because packs contribute providers and the adapter
registry — not the profile schema — decides which ids instantiate. A
contributed id with no adapter fails closed at use time, never at parse
time. `serverId`'s default becomes **neutral inference**: a section that
names a provider but not its server reaches through the server of the same
id (the common case, and the shape hand-written sections had before
`serverId` was a separate field); an explicit `serverId` always wins, and
`provider: none` selects nothing. The inference carries no technology
name, so the ratchet stays clean.

### 3. `kit rails` becomes `kit codeintel`, driven by pack data

The command is technology-neutral end to end:

- `setup` resolves the contribution to install: auto-detect by running
  the shipped packs' `detection` evidence against the repository (the
  pack that detects this repo and declares a contribution wins), or
  `--pack <id>` to choose explicitly. Two live contributions are a
  refusal listing both, never a silent pick. Then the old order holds:
  server installed and enabled (user-level registry), profile ensured
  (`kit init`, or `--no-init` to refuse), selection appended — never
  overwriting an existing `codeIntelligence` section.
- `doctor` runs the same six checks with the same names and semantics,
  with the first check renamed `rails` → `pack`: the pack detects this
  repository; the profile selects the contribution's provider; the server
  is registered and enabled; the read-only tools the built-in server
  definition grants are all present (expected list from the external-MCP
  catalog; a server without a built-in definition reports its granted
  count instead of claiming verification); the executable is on PATH; and
  a real health call goes through the broker, judged against the declared
  contract.

`kit rails` is removed in the same commit. There is no deprecation shim:
a shim would be a new file carrying the token the ratchet exists to
remove. The migration is one line in the guide: `kit rails setup` →
`kit codeintel setup` (auto-detection makes the command shorter, not
longer). The version bump is release-please's `feat`; the repo has
shipped comparable contract breaks in the 1.x line before with loud
migration notes (`policies` → `ruleSets` made legacy manifests a
validation error, ADR-0023 addendum), and this command requires a
manually installed external server, so the affected surface is the
documented guide flow, updated in the same PR.

### 4. Core exports the loader path

`core/src/packs/index.ts` becomes the public barrel: `loadPackSet`,
`loadPackDirectory`, `resolvePacks`, `createRepoView`,
`matchesKitRange`, and their types. The CLI consumes it through a small
`application/first-party-packs.ts` (load the shipped packs, resolve them
against a repository). Core stays pure: all I/O-boundary decisions
(symlink refusal, bounded reads) were already made in the loader.

## Scope of this round

- Shipped: the `ruby-rails` first-party pack (detection: `config/routes.rb`;
  the full code-intelligence contribution), the loader consumption path,
  the generic command, ported tests, the baseline lowered in-commit
  (rails.ts 56 → 0; dispatcher and host-mcp comment references with it).
- Deliberately not in this round: migrating the other five builtin stack
  definitions to pack files (they carry no code-intelligence
  contribution; they move when `kit init`/`kit new` read the loader
  path), and `host-mcp.ts`'s `RUNTIME_COMMANDS` (the per-file ratchet
  forbids moving those tokens into `catalog.ts` — its baseline would
  grow; it is listed here as remaining provider surface).

## Honest limits

- The pack's detection serves the code-intelligence path only; `kit init`
  still detects stacks through the legacy builtin definitions until the
  P3 migration continues.
- The grants check verifies against the built-in server definition; a
  custom-installed server entry cannot be verified beyond reporting what
  it grants, and the check says so.
- Auto-detection runs evidence rules only; a repository matching two
  shipped contributions is a refusal, which is correct but means the
  `--pack` flag is the only path for deliberately mixed repositories.
- External (non-first-party) pack directories are not wired anywhere yet;
  the loader supports them, the CLI does not look for them. That is the
  next step of the migration, unchanged.

## Alternatives considered

- **Keep `kit rails` as an alias printing a deprecation note**: rejected —
  any shim re-adds the token the ratchet removes, and the alias would
  have to live in a guarded root.
- **Move the health judgement into the provider adapter
  (`rfe-bridge.ts`)**: rejected — the command would import a
  Rails-named module, re-coupling the command layer to a provider; the
  contract facts are pack data, which is the point of the extraction.
- **Pack directory at the repository root with a build-time copy**:
  rejected — two locations to keep in sync and a second sync script; the
  in-package directory needs neither.
- **Wait for all six builtin packs, ship one big migration**: rejected —
  the audit item names `rails.ts`; landing the loader consumption path
  with one real pack proves the path, and the remaining packs move
  incrementally with `kit init` behind them.
