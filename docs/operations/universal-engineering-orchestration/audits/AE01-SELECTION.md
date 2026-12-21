# AE-01 repository selection

- Date: 2026-12-21
- Status: **Proposed**. No repository has been run against the scenario.

## Selected repository

`agentic-sdlc-kit`, at a commit on its `main` branch.

Reasons:

- It is the canonical owner of the design, so its code is the most available and stable target for a fixture.
- It has traceable multi-file behavior (for example, `kit work route` in `packages/cli/src/commands/work.ts` calls `routeWork` in `packages/core/src/work/route.ts`, which calls `classifyWork`, selects skills and returns a `WorkRoute`). Source, tests and documentation for that path exist in the same repository.
- It has the source, configuration and tests that the scenario requires, and it has a documented discrepancy between the route's guidance and the repository's own status (the host-variable test leak recorded as issue #403).
- It can be run locally without cross-repository setup, so the fixture stays self-contained.

## What the fixture still needs

- A pinned commit SHA. Use the tip of `main` at the time the fixture is created, recorded in the manifest.
- An optional specialized analyzer in an available and an unavailable variant. The code-intelligence provider is `rails-flow-explorer`, which is not relevant to this repository. A generic provider or the unavailable variant alone is acceptable.
- The before-and-after repository inspection that establishes no source was modified. The two checks in pull request #399 supply the no-change part once that pull request is merged.
- The 14 assertions in `fixtures/universal-engineering-orchestration/ae01-explanation/fixture.yaml` are all `not_run`.

## Alternatives considered

- `nexum`: traceable multi-file behavior and already traced, but cross-repository setup and a larger surface.
- `rails-flow-explorer`: a code-intelligence provider, but it is a Rails application and not representative of the Kit's own behavior.
- `local-workbench`: a Next.js application, but it is not part of the Kit's own test surface.

No register ID has been assigned to this record.
