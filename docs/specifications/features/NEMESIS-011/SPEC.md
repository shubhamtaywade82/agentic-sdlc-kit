# NEMESIS-011: Retire the kit-internal CI agent (CD-01 execution)

## Overview

Execute the CD-01 decision recorded in ADR-0048: delete the internal
`tools/ci-agent` duplicate, correct the prose that still attributes
workflow behavior to it, and land the `dup.ci.test.ts` guard that keeps
the kit at one CI authority — the standalone vendored action.

## Problem

ADR-0048 decided the retirement; the duplicate is still on disk. Every
workflow already invokes the vendored standalone action
(`./.github/actions/ci-agent`, byte-pinned by MANIFEST.json), so the
internal copy is pure maintenance surface: two CI implementations to
audit for fail-closed behavior, with prose in three workflows and the
kit's CI manifest still pointing reviewers at the retired code.

## Scope

### In Scope

- Delete `tools/ci-agent/` entirely.
- Update the prose that references it: the three AI workflow headers,
  `.nemesis/ci-agent.yml` (drop the stale deny path and re-home the
  guard comment), and the fix-corpus README's tooling instructions.
- Add `scripts/dup.ci.test.ts` (registered in `test:tooling`, which
  `pnpm run verify` and CI already run): the duplicate stays retired,
  no workflow or manifest references it, the vendored action remains,
  and no kit package depends on an internal CI agent.

### Out of Scope

- The vendored action tree (CI-006 keeps it byte-pinned).
- Historical documents (ADRs, the program, the integration spec,
  feature specs) that record the decision — references there are
  history, not live wiring.
- The fix-corpus task fixtures (historical benchmark data).
- Anything in the standalone ci-agent repository.

## Actors

- Maintainer: deletes; the guard keeps it deleted.
- CI: runs `test:tooling` on every PR (already wired).
- Reviewer: ADR-0048 records why.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Tooling-test pattern | reuse | `scripts/workflow-permissions.test.ts:1-30` (node:test, no YAML dep) |
| `test:tooling` registration | extend | `package.json:25` (runs in CI and `pnpm run verify`) |
| Vendored action (untouched) | reuse | `.github/actions/ci-agent/MANIFEST.json` (CI-006) |
| Decision record | reuse | `docs/adr/ADR-0048-ci-consolidation-plan.md` |

## Functional Requirements

- FR-001: `tools/ci-agent` no longer exists; nothing in the build,
  workflows, or workspace references its code.
- FR-002: The three AI workflow headers describe the vendored action,
  not the retired directory.
- FR-003: `.nemesis/ci-agent.yml` drops the `tools/ci-agent/**` deny
  path (nothing there to deny) and names the standalone product as the
  guard's home.
- FR-004: `dup.ci.test.ts` fails if the directory reappears, if any
  workflow or the manifest references it, if the vendored action is
  missing, or if a kit package depends on an internal CI agent.

## Non-Functional Requirements

- NFR-001: The rest of `pnpm run verify` (including `test:tooling`)
  stays green after the deletion.
- NFR-002: The vendored action and its MANIFEST are untouched.
- NFR-003: Historical docs are not rewritten.

## Acceptance Criteria

- ACC-001: `dup.ci.test.ts` passes after the retirement and is
  registered in `test:tooling` (so CI and `pnpm run verify` enforce it).
- ACC-002: No live wiring references `tools/ci-agent`: workflows,
  `.nemesis/ci-agent.yml`, and the fix-corpus README are updated; the
  deletion is complete (`git grep` clean outside historical documents).

## Edge Cases

- The guard itself mentions `tools/ci-agent` in its message strings —
  it greps workflows and the manifest, not itself (script files are not
  scanned; the guard's own strings are the alarm, not a reference).
- A future reintroduction under a different name is caught by the
  dependency check (no internal CI agent package) — naming alone is not
  the invariant; duplication is.
- The fix-corpus task fixtures keep their historical references — they
  are benchmark data, not live wiring.

## Dependencies

- ADR-0048 (merged) — the decision this executes.
- The vendored action (merged, CI-006-guarded).

## Risks

- RISK-001 (medium): Deleting a directory with its own tests loses
  coverage — that coverage belongs to the standalone product, which has
  its own suites; ADR-0048 records the mapping.
- RISK-002 (low): A hidden reference could break CI — the full `pnpm
  run verify` plus the guard's greps are the evidence.

## Open Questions

- Q-001: None — ADR-0048 fixed the plan; this executes it.
