# Set up a Next.js/React/Bun workbench

For `local-workbench`-style projects: Bun commands, typecheck/lint/tests/build, optional browser e2e, CI Agent integration.

## 1. Profile

```bash
kit inspect .
kit init .   # nextjs-workbench profile
```

Profile concerns (plan D2/D4): Bun scripts preserved exactly as the project defines them, typecheck, lint, unit/component tests, build, browser smoke tests for critical journeys, accessibility checks where relevant, dependency/secret scanning. Do not require a full browser e2e suite for every small change; select it by impact and risk (plan I4).

## 2. Verification contract

Keep your existing Bun scripts (`bun run build`, `bun run test`, ...) — the Kit records them and never introduces a new package manager.

## 3. Deterministic CI

The reusable Node CI workflow from `engineering-workflows` runs your verify command on the Node matrix; Bun-specific runners remain in your repository if the reusable matrix does not fit. Adoption is gated on WF-003 (pilot on `local-workbench`).

## 4. Optional integrations

- React skills via `kit skills`.
- Agentic Mods for Claude Code.
- CI Agent Action for advisory review.

## Rollback

Revert workflow pins and remove generated `.ai-kit/` files.

## Status

- **Proposed:** `nextjs-workbench` profile and the Bun/Next workflow pilot on `local-workbench` (plan KIT-002, WF-003).
