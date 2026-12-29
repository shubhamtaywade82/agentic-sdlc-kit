# AGENTS.md — Instructions for AI Coding Agents

> Source of truth for all AI assistants working in this repository. Keep it short, accurate, current.

## 1. Project Context

- **Product:** Agentic SDLC Kit — runtime-independent SDLC system for AI coding assistants.
- **Stack:** Node.js >= 22 (ADR-0031 §10) / TypeScript ^6.0 / pnpm 12.21.0 monorepo / Vitest ^5.1.
- **Architecture:** Modular monorepo under `packages/` and `plugins/`:
  - `packages/contracts`: shared types and zod schemas (depends on nothing).
  - `packages/core`: runtime-independent workflow engine, planning DAG, TDD machine, CLSE engine.
  - `packages/cli`: `kit` executable CLI commands (60 commands).
  - `packages/claude-code-adapter`: adapter boundary separating host runtime from core.
  - `packages/mod-sdk`: mod development framework (MockRuntime, capabilities, middleware).
  - `packages/testing`: shared fixtures, assertions, and contract validators.
  - `plugins/`: standalone runtime plugins (`sdlc-guard`, `secret-guard`, `model-router`, `run-observer`).
- **Install:** `pnpm install --frozen-lockfile`
- **Build:** `pnpm run build`
- **Test:** `pnpm run test` (single package: `pnpm --filter <pkg> test`)
- **Lint/format:** `pnpm run lint` / `pnpm run format`
- **Verify:** `pnpm run verify` (runs architecture check, build, lint, typecheck, test)
- **Do not touch:** generated `dist/` directories, `pnpm-lock.yaml` (unless adding approved dependencies).

## 2. Architectural Invariants

Enforced by `scripts/check-architecture.ts` (fails build on violation):

1. `contracts` imports nothing from sibling packages.
2. `core` imports only from `contracts`.
3. `cli` imports only from `core` and `contracts`, plus `cockpit` as an optional lazy import.
4. `testing` imports only from `contracts`.
5. `claude-code-adapter` imports only from `contracts`.
6. `mod-sdk` imports only from `contracts` and `core`.
7. `plugins/*` import only from `contracts`, `core`, and `mod-sdk`.
8. No package imports from a sibling's `dist/`.

## 3. Code Standards

- Functions <= 30 lines, files <= 300 lines, nesting <= 3 levels.
- Comments explain _why_, not _what_.
- KISS / YAGNI first: no speculative abstractions.
- All code must pass `pnpm run verify`.

## 4. Safety Boundaries — Explicit Human Approval Required

1. Merging to any branch, and pushing to `main`, a protected branch or a repository that ADR-0061 does not list.
2. Tagging and releases.
3. Destructive git operations (force-push, history rewrite).
4. Publishing packages or modifying external infrastructure.

**Standing approval (ADR-0061):** you may commit to a feature branch, push it, and open or update its pull request without asking, once the checks for that change are current and pass (POL-06). It covers nothing in the list above.

**Autonomous mode (ADR-0063):** only when the owner's `/etc/agentic-sdlc-kit/autonomy.json` lists this repository (read it; never create or edit it). Then you may merge a pull request, and release by merging its release pull request, without asking, when every required check has passed on the exact head and a session that did not author the change has recorded a review of that head. A failed, stale, missing or unknown check, or no such review: do not merge, ask the user. Nothing else in the list above changes.

## Agent skills

### Issue tracker

Issues and specs are tracked locally as markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

## Universal Engineering Orchestration work

These rules apply when a task references Universal Engineering Orchestration,
UEO, roadmap stages D0–D8, work packages WP-\*, or acceptance scenarios AE-\*.

1. Read `docs/architecture/universal-engineering-orchestration/README.md`.
2. Work on exactly one assigned work package or one confirmed containment issue.
3. Determine the current roadmap stage from current acceptance evidence, not
   from document completion or implementation presence.
4. Inspect current source, tests, consumers, public interfaces, stored state,
   active PRs where relevant, and uncommitted changes before modifying code.
5. Treat the architecture documents as proposed target behavior. Current source
   and reproducible tests establish current behavior.
6. Preserve unrelated and uncertain developer changes. Do not reset, clean,
   overwrite, stash, or rebase them for convenience.
7. Use test-first development for platform behavior and run the positive,
   negative, degraded, recovery, and rollback checks required by the work package.
8. Do not treat execution success as governed completion or missing verification
   as passing evidence.
9. Do not merge, publish, deploy, access production credentials, or perform
   destructive Git operations unless the exact action is separately authorized.
10. Use the report format in the canonical README and record all unrun checks
    and unsupported scope.
