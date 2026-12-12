# ADR-0048: One CI authority — retire the kit-internal CI agent (CD-01)

- Status: Accepted (decision recorded; execution is a separate W1 row)
- Date: 2026-12-12
- Deciders: nemesis (owner), agentic-sdlc-kit maintainer
- References: `docs/architecture/NEMESIS_PROGRAM.md` §2 (CD-01), §1.2 (RP-12),
  ADR-0047 (contracts authority), ADR-ECO-008 (AI execution boundary)

## Context

The ecosystem inventory found two CI-agent implementations:

1. **Standalone `ci-agent`** (`shubhamtaywade82/ci-agent`, published as
   `@nemesis-oss/ci-agent*`) — the CI product: plan executor, GitHub
   provider, Ollama Cloud connectivity canary, toolchains, CLI.
2. **Kit-internal `tools/ci-agent`** (`@agentic-sdlc-kit/ci-agent`, private) —
   an advisory Ollama Cloud PR review / CI-failure autofix agent with a
   fail-closed review gate, edit policy, security guards, log minimizer,
   and an Ollama Cloud connectivity probe.

The program assigns CI execution + GitHub integration (RP-12) solely to the
standalone `ci-agent`. Keeping a second runner inside the kit violates the
single-writer registry and doubles the surface that must be audited for
fail-closed behavior.

## Inventory: what `tools/ci-agent` contains today

| Capability | Location | Standalone equivalent |
| --- | --- | --- |
| Advisory PR review (gated, comment-only) | `tools/ci-agent/src/review/*` | `packages/cli` review commands + `packages/github` (PR checks/comments) |
| CI-failure autofix proposals (bounded, human-gated) | `tools/ci-agent/src/autofix*` | `packages/cli` autofix commands |
| Scheduled issue repair | `tools/ci-agent/src/issues/*` | `packages/cli` + `packages/github` |
| Ollama Cloud **connectivity canary** | `tools/ci-agent/scripts/probe-cloud.ts` | **already migrated**: `packages/ollama-cloud/src/probe.ts` (auth/transport → model tag → schema-conformant inference) |
| Edit policy / security guards / log minimizer | `tools/ci-agent/src/*`, enforced by tests | enforced in the standalone product's own suites |

Workflow wiring: `.github/workflows/ai-review.yml`, `ai-autofix.yml`, and
`ollama-cloud.yml` already invoke the **vendored standalone action**
(`./.github/actions/ci-agent`, byte-pinned by `MANIFEST.json` and checked by
the CI-006 test). Their prose still names `tools/ci-agent`, which is the
residual confusion this decision removes.

## Unique capabilities

Exactly one candidate was unique to the kit-internal agent: the Ollama Cloud
connectivity canary. It is already implemented in the standalone product
(`packages/ollama-cloud/src/probe.ts`, parity matrix row 8: auth/transport,
configured model tag, schema-conformant structured inference). **No unique
capability remains unmigrated.**

## Decision

The standalone `ci-agent` is THE CI product (RP-12). The kit-internal
`tools/ci-agent` is retired:

1. The kit keeps **no CI execution or GitHub integration logic**; when the
   engine needs CI, it consumes the `CiPort` interface
   (`packages/contracts/src/control-plane/ports.ts`, CT-05) implemented by
   `ci-agent/adapter`.
2. The workflow prose comments that still attribute behavior to
   `tools/ci-agent` are updated to name the vendored action.
3. `tools/ci-agent/` is deleted once nothing references it; `dup.ci.test.ts`
   (the CD-01 execution row) guards the deletion and blocks reintroduction of
   CI execution/GitHub logic inside the kit.

Retirement of `tools/ci-agent` is **execution work** scheduled as the W1
`dup.ci.test.ts` row — a deletion PR that follows this decision, not part of
this record.

## Consequences

- One CI runner, one audit surface: all CI execution changes land in the
  standalone repo.
- The kit's AI advisory workflows keep their human-gated, fail-closed
  behavior unchanged — they already run the vendored standalone action.
- `CiPort` becomes the only coupling point between the kit engine and CI.
