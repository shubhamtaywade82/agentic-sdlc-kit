# ADR-0061: NEMESIS spec v1.2.0 — standing approval for feature-branch pushes and pull requests

- Status: Proposed (accepted when the pull request that adds it merges)
- Date: 2026-12-26
- Deciders: nemesis (owner)
- Amends: `docs/architecture/NEMESIS_SPEC.md` v1.1.0 (sha256 `28807b5012ea2af3389ad43b35bf541948113d17ce097fb15a199b8f207d18c2`)
- Result: `docs/architecture/NEMESIS_SPEC.md` v1.2.0 (sha256 `52801e96bd3b0465fd4650bcbb1fd0a024644a419e2be8be3f340a5c52987c2b`)
- Related: ADR-0046 (digest pinning), ADR-0050 (POL-06 gates Git actions), ADR-0060 (standing grants), backlog REG-015

## Context

Spec §12.1 puts push in R3, "Explicit human approval". Commits and pull requests carry the same band
(ADR-0050). Read literally, an agent must ask before each one. The owner's standing pull-request policy
says otherwise: one scope, one branch, one draft pull request opened early, and follow-ups pushed to it.
ADR-0050 left the conflict open as REG-015.

The engine does not settle it. `decideOperation` allows an R3 operation when the ceiling is R3 and POL-06
evidence is fresh. It has no input that says whether a person approved.

## Decision

1. The owner's approval for R3 may be standing. §12.1 gains a "Standing approval" clause that says when a
   recorded one counts as the explicit approval.
2. This ADR is the first such record. On 2026-12-26 the owner approved, without being asked each time:
   - `commit` on a feature branch;
   - `push` to a branch that is neither the default branch nor protected;
   - `pull-request`: opening a pull request or updating its text.

   Scope: agentic-sdlc-kit, nexum, agent-memory-kit, ci-agent, rails-flow-explorer, agentic-mods,
   agentic-rails-pack and ollama-sdk. It lasts until a later ADR withdraws or replaces it.
3. Current evidence is still required. POL-06 denies all three actions on failed, stale, missing or
   unknown evidence, and lockdown still denies every R3 operation.
4. Nothing else changes. The risk-band table keeps its v1.0.0 text, R3 stays the ceiling, and the standing
   approval does not cover a push to the default or a protected branch, a force-push, a merge, a release,
   a publish, a shared-service change or any R4 operation. Approvals the owner gave for those elsewhere
   are neither widened nor withdrawn here.
5. The spec moves to v1.2.0: no identifier, state, gate, rule, band or verdict changes.

## Consequences

- An agent working in a listed repository may push its feature branch and open its pull request once the
  checks for that change are current, without a question.
- No engine code changes and no verdict changes. What the engine still cannot do is refuse an R3 action
  that nobody approved, because no host tells it. Closing that gap needs a trusted approval input and is
  separate work; this ADR does not claim it is enforced.
- `AGENTS.md` §4 in this repository grants the same standing approval. The owner chose that on 2026-12-26,
  after this ADR was accepted; until then it asked before any push.
- Task contracts keep `git_push: approval_required`. A standing approval satisfies it for the actions in
  point 2; `forbidden` still forbids them.
- Pointers in other repositories stay on the version they pin (ADR-ECO-007).
