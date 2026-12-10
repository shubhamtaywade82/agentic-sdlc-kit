# REV-004: Ruby/Rails Review Stack Catalog, External MCP Catalog, and Documentation

## Overview

Complete first-class code review adoption for Ruby and Rails by adding read-only/isolated Ruby/Rails MCP servers to the `kit mcp` catalog, enriching review skill recommendations, documenting the complete gem/tool/MCP ecosystem and ADR-0032, and exercising the workflow against `fixtures/fixture-rails-api`.

## Problem

`kit mcp install` only knows `rails-flow-explorer`, `ADR-0032` and the complete Ruby/Rails review tool/gem/MCP guide do not yet exist in `docs/`, and `fixtures/fixture-rails-api` has no end-to-end `kit review` smoke test.

## Scope

### In Scope
- Expand `packages/cli/src/application/external-mcp/catalog.ts` via data-driven `catalog-extras.json` for `ruby-agent-skills`, `rails-mcp-server`, and `coatepec`.
- Enrich `WORKFLOW_SKILLS['review']` in `packages/core/src/stacks/skills-pack.ts` with `stack-minimality-review` and `rubocop`.
- Author `docs/adr/ADR-0032-first-class-code-review.md`, `docs/guides/ruby-rails-code-review.md`, and `README.md` `kit review` workflow docs.
- Add end-to-end `kit review` fixture smoke test against `fixtures/fixture-rails-api`.

### Out of Scope
- Auto-granting write/database/console MCP servers (`postgres-mcp-pro`, `ruby-console-mcp`, `debug-mcp`) — these remain opt-in and documented only per `ADR-0020`.

## Actors

- Developer: installs companion MCPs and configures Ruby/Rails review profiles
- HostAgent: consumes `kit mcp` + companion MCPs and runs `kit review`

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Built-in external MCP catalog | extend | `packages/cli/src/application/external-mcp/catalog.ts:55` |
| Skills-pack workflow stage mapping | extend | `packages/core/src/stacks/skills-pack.ts:212-215` |
| Committed Rails fixture | reuse | `fixtures/fixture-rails-api` |
| Review CLI & journal verification | reuse | `packages/cli/src/commands/review.ts`, `packages/core/src/workflows/journal.ts` |

## Functional Requirements

- FR-001: Support `kit mcp install` for `ruby-agent-skills`, `rails-mcp-server`, and `coatepec` with strict least-privilege capability grants (`repository.read`, `process.test`).
- FR-002: Document `ADR-0032` and the complete Ruby/Rails gem, RuboCop plugin, MCP, and skill catalog in `docs/`.
- FR-003: Verify end-to-end `kit review` lifecycle on a temporary git copy of `fixtures/fixture-rails-api`.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts` (zero new technology tokens in `core`/`cli`).
- NFR-002: Keep all functions <= 30 lines, files <= 300 lines, nesting <= 3 levels, and parameters <= 4.

## Acceptance Criteria

- ACC-001: `catalogIds()` includes `rails-flow-explorer`, `ruby-agent-skills`, `rails-mcp-server`, and `coatepec`, and `installServer`/`removeServer` validate and manage them cleanly.
- ACC-002: `recommendSkillsForStage('ruby-rails', 'review')` includes `ai-code-review`, `change-review`, `stack-minimality-review`, and `rubocop`.
- ACC-003: `fixtures/fixture-rails-api` passes an end-to-end `kit review` run (`start` -> `collect` -> `analyze` -> `resolve` -> `verify` -> `kit journal --verify`).

## Edge Cases

- External MCP servers in `catalog-extras.json` must fail validation if any capability or server id violates `ExternalMcpServerSchema`.

## Dependencies

- `REV-001`, `REV-002`, and `REV-003`.

## Risks

- RISK-001 (low): `catalog.ts` must resolve `catalog-extras.json` both from `src/` (Vitest) and `dist/` (built CLI).

## Open Questions

- Q-001: None (resolved)
