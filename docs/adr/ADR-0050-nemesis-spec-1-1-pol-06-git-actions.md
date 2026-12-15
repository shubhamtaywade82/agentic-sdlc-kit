# ADR-0050: NEMESIS spec v1.1.0 — POL-06 gates commit, push and pull requests

- Status: Proposed (accepted when the owner approves the pull request that adds it)
- Date: 2026-12-15
- Deciders: nemesis (owner)
- Amends: `docs/architecture/NEMESIS_SPEC.md` v1.0.0 (sha256 `a6fbf11e7dfe681a11b9559a8418144eae34e52be510541c7cc65893bc665595`)
- Result: `docs/architecture/NEMESIS_SPEC.md` v1.1.0 (sha256 `87057a1d6556f6388728bd4f48a1f929a0695d118e26dd25752c1d714f186b0a`)
- Related: ADR-0046 (conformance and digest pinning), ADR-ECO-007 (immutable pins), backlog KIT-018, REG-015

## Context

POL-06 in v1.0.0 read "PR/release attempted with stale or missing evidence ⇒ DENY". The policy engine
checked evidence freshness only for `release` and `publish`. The marketplace evidence gate sent commits,
pushes and pull-request creation to the engine as `push`, and `push` was not checked, so in enforce mode
a commit or push over failing or stale checks was allowed. The spec text and the engine disagreed, and
the engine was the weaker of the two.

## Decision

1. POL-06 covers `commit`, `push`, `pull-request`, `release` and `publish`. Any value of
   `evidenceFresh` other than `true` (failed, stale, missing, unknown) produces DENY. Advisory strictness
   still downgrades POL-06 to ASK, as it did in v1.0.0; POL-08, POL-09 and POL-10 stay never-downgradable.
2. Hosts pass each Git action as its own operation kind. The engine records the kind in the audit line.
3. Risk: commit is R1, pull-request is R3 beside push. Whether R3 is the right default for push and
   pull requests under the owner's approved branch and draft-PR workflow is a separate decision
   (REG-015) and is not changed here.
4. The spec moves to v1.1.0. This is a minor version: no identifier, state, gate or schema is removed or
   renamed, and no rule changes its verdict; POL-06's scope widens. Documents that require
   "NEMESIS-SPEC >= 1.0.0" (for example `NEMESIS_PROGRAM.md`) remain satisfied.
5. In-repository pins move together: `NEMESIS_SPEC.sha256` and `packages/core/src/control-plane-spec.test.ts`.
   The test also requires the POL-06 row to name every evidence-gated action, so the text and the engine
   cannot drift apart again without a failing build.

## Consequences

- Hosts that relied on the narrower rule see DENY (or ASK in advisory mode) for commits, pushes and pull
  requests without current passing evidence. Migration steps are in
  `docs/guides/12-upgrade-and-troubleshoot.md`, "Policy behaviour changes".
- Whether the Kit package release that carries this change is a minor security fix or a major release is
  the owner's decision, recorded on the release pull request.
- Pointers in other repositories (`docs/nemesis-kit-pin.md` in nexum, agent-memory-kit and ollama-sdk) pin
  v1.0.0 at a Kit commit. Under ADR-ECO-007 those pins are immutable and stay valid; moving them to v1.1.0
  is a follow-up in each repository after this change merges.
- Historical records that cite v1.0.0 and its digest (ADR-0046, ADR-0047, the NEMESIS-001 feature
  specification and plan) describe what was accepted at the time and are not rewritten.
