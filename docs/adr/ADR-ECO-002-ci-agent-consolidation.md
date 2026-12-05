# ADR-ECO-002: CI Agent consolidation into the standalone product

Status: accepted (ecosystem baseline, 2026-12-05)

## Context

Two CI-agent implementations exist:

1. **Standalone `ci-agent`** (canonical): repo-agnostic core orchestration and policy, Ollama Cloud adapter, GitHub adapter, toolchain detection/parsers, CLI (`run`, `doctor`) and a pre-bundled Node 24 GitHub Action. Its repository configuration lives in a versioned manifest: `.nemesis/ci-agent.yml`.
2. **Kit-local `agentic-sdlc-kit/tools/ci-agent`**: a private 0.1.0 implementation with its own workflows, review gate, autofix policy, canary and `@nemesis-oss/ollama-sdk` dependency.

Two implementations mean security controls, review budgets and autofix gates drift independently; consumers receive different behaviour depending on which repository they look at.

## Decision

The standalone `ci-agent` is the canonical CI-agent product (ADR-ECO-001). The Kit-local implementation becomes a **migration source only** and is removed after parity is demonstrated and the Kit has run one complete release cycle on the shared Action.

Migration order (plan §16, Phase 2):

1. **CI-001** — write the capability parity matrix (`docs/product/ci-agent-parity-matrix.md`); every capability is marked migrate, replace, retire or Kit-specific.
2. **CI-002** — implement missing reusable Kit behaviour in the standalone `packages/*` boundaries, never as copied Kit-only source; no Kit-specific imports enter the shared core.
3. **CI-003/CI-004** — complete the Action documentation, sample manifests, external fixture, and `ci-agent init`/`validate`/`doctor` for a safe first-run experience.
4. **CI-005** — publish the coordinated package and Action release train through npm-release-kit.
5. **CI-006** — migrate the Kit to the published Action plus `.nemesis/ci-agent.yml`; Kit-specific triggers and gates stay as caller workflows, not duplicated agent logic.
6. **CI-007** — remove `tools/ci-agent` and its private package after the documented rollback window; preserve migration notes and add an architecture guard preventing a local copy from reappearing.

## Security invariants (release blockers)

1. The agent never checks out or executes untrusted PR source code.
2. Review is COMMENT-only; the agent never approves, requests changes or merges.
3. Autofix requires a same-repository target, an unchanged expected head SHA, explicit opt-in and a bounded attempt budget.
4. Autofix creates a draft PR; it never commits to a contributor branch or merges.
5. A GitHub App installation token is required for mutation paths that must trigger downstream CI.
6. Source sharing to a cloud model is disabled by default for internal/private repositories.
7. Model output is schema-validated; invalid output fails closed.
8. Deterministic CI remains independent of LLM availability.

## Consequences

- No parity item is considered complete until a test proves the behaviour.
- The Kit keeps a provider canary only if it tests the shared adapter and stays separate from deterministic CI.
- Rollback evidence and migration notes are retained in the Kit repository.
