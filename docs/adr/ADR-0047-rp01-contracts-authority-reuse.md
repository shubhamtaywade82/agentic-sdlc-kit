# ADR-0047: Reuse `@agentic-sdlc-kit/contracts` as the NEMESIS RP-01 authority

- Status: Accepted
- Date: 2026-12-12
- Deciders: nemesis (owner), agentic-sdlc-kit maintainer
- References: `docs/architecture/NEMESIS_SPEC.md` v1.0.0 (§9.4, §13),
  `docs/architecture/NEMESIS_PROGRAM.md` v1.0.0 + Amendment A-001 (§13),
  ADR-0046 (control-plane conformance)

## Context

The NEMESIS cross-repository program (v1.0.0, §1.1/§4) proposed a new repo,
`nemesis-contracts`, as the leaf contracts package that every other repository
would import: schemas, enums, ID patterns, the canonical diff fingerprint, and
port interfaces. The stated motivation was a repo-neutral leaf so that non-kit
repositories (agent-memory-kit, ci-agent, ollama-sdk, nexum, agentic-rails-pack)
could consume shared shapes without depending on the kit repo itself.

That motivation conflates two things: the requirement (exactly one
zero-dependency contracts authority) and a proposed vehicle (a new repo and a
new npm package identity).

## Decision

We drop `nemesis-contracts`. The NEMESIS RP-01 authority is the kit's existing
`packages/contracts`, published as `@agentic-sdlc-kit/contracts`.

- RP-01 (schemas, enums, IDs, fingerprint algorithm) owner:
  `agentic-sdlc-kit/packages/contracts`.
- Downstream repositories consume the published `@agentic-sdlc-kit/contracts`
  npm package (they never import kit engine packages).
- CT-01..06 exports (SPEC schemas, port interfaces, `computeFingerprint`,
  enums) land in `packages/contracts`.
- Program Amendment A-001 (NEMESIS_PROGRAM.md §13) records the mapped
  consequences for DEP-01/DEP-02, HS-01, ENF-02/03/04, and the XT-C1 row.

## Alternatives considered

1. **New `nemesis-contracts` repo (rejected).** It would duplicate publishing
   infrastructure, split the versioning point (two release trains to keep in
   lock-step), force a mechanical migration of every consumer, and add a
   second schema namespace to police — all cost, no consumer-visible capability
   gain. KISS/YAGNI applies.
2. **Rename `@agentic-sdlc-kit/contracts` to a `@nemesis-oss/*` identity
   (rejected).** A rename breaks existing published consumers for a branding
   preference; the existing package name is already the ecosystem's contracts
   channel.

## Consequences

- One contracts leaf, one versioning point: kit releases version contracts.
- `packages/contracts` remains dependency-free (architecture invariant;
  enforced by `scripts/check-architecture.ts`), so downstream repos that depend
  on it do not transitively pull the kit engine.
- The kit's architecture invariant "core imports only contracts" already
  implements DEP-01; no new enforcement code is required for the kit side.
- ENF-02/03/04 (single schema source, single fingerprint, single enums) target
  `packages/contracts` as the sole definition site.
- The canonical fingerprint implementation should live in contracts
  (ENF-03): `packages/core/src/workflows/evidence-binding.ts` currently holds
  the Phase 1 implementation; moving/porting `computeFingerprint` into
  contracts is a follow-up task (W1, XT-C1) so the algorithm has exactly one
  home, with core importing it.
