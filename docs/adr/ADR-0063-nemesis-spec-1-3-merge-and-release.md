# ADR-0063: NEMESIS spec v1.3.0 — merge and release in autonomous mode

- Status: Proposed (accepted when the pull request that adds it merges)
- Date: 2026-12-28
- Deciders: nemesis (owner)
- Amends: `docs/architecture/NEMESIS_SPEC.md` v1.2.0 (sha256 `52801e96bd3b0465fd4650bcbb1fd0a024644a419e2be8be3f340a5c52987c2b`)
- Result: `docs/architecture/NEMESIS_SPEC.md` v1.3.0 (sha256 `4afc22f591e7c0a8dfec5dde2513106928f96b2adb4d007432d685fb444d21da`)
- Related: ADR-0061 (standing approval), ADR-0062 (autonomous mode)

## Context

ADR-0061 left merges and releases to an explicit approval each time. On 2026-12-28 the owner chose to have
the ecosystem carry work through on evidence, with merges and releases going ahead once required checks and
an independent review pass.

## Decision

1. In a repository that autonomous mode (ADR-0062) covers, the standing approval also counts for `merge`
   and for `release` through the release pull request and its publish workflow.
2. Both need every required check passed on the exact head, and a review of that head by a session that did
   not author it. A failed, stale, missing or unknown check, or no review, is a DENY.
3. Repositories: those listed in ADR-0061.
4. Unchanged: R3 stays the ceiling; force-pushes, direct pushes to the default branch, publishing from an
   agent's shell, shared-service changes, production deploys, destructive data operations and security
   bypasses still need the owner.

## Consequences

- `AGENTS.md` §4 carries the same grant.
- No engine or guard code changes. Nothing enforces the two conditions: an agent follows them. The forge
  does not require a review on the default branch.
- While authors and reviewers share one forge account, "did not author" cannot be proven from the forge.
  A separate reviewer account or app would make it checkable.
- Release pull requests opened with the workflow token get no checks until a person approves the run, so
  they stay with the owner until the release workflow uses an app token.
