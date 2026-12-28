# HOST-001: OpenCode User-Scope and Project-Scope MCP Registration

## Overview

Register the kit MCP server in OpenCode's user-scope `~/.config/opencode/opencode.json` as well as project-scope `opencode.json`, so `kit host install opencode` makes the kit MCP tools available in every project without a project-local config while project installs keep working unchanged.

## Problem

1. `opencodeTargets()` in `packages/core/src/host-instructions/targets.ts` emits the `mcp.servers.kit` target only at project scope (`opencode.json`). `kit host install opencode` defaults to user scope, so a normal user-scope install leaves OpenCode without the kit's MCP server, unlike `claude-code`, which also writes user-scope MCP config.
2. OpenCode runs local MCP servers per project directory with the workspace as the default working directory when `cwd` is omitted. A user-scope entry therefore roots `kit mcp` at whichever project the session is using, while a project `opencode.json` is only present in projects where someone wrote machine-specific paths.

## Scope

### In Scope
- Emit `.config/opencode/opencode.json` at user scope with `mcp.servers.kit` (`type: "local"`, `command` array with the resolved kit path plus `mcp`, and `environment` PATH) when `kitMcp` is resolved.
- Keep the existing project-scope `opencode.json` target, instruction block, commands, and guard-plugin targets unchanged.
- Merge the `kit` entry into existing OpenCode config on apply, preserving unrelated keys and other servers, with existing refusal and `--force` semantics.
- Add core planner tests and a CLI user-scope install test using temporary home/project directories, and update host documentation to state both scopes.

### Out of Scope
- Editing a user's real OpenCode configuration from repository tests.
- Pinning `cwd` or setting `pool` on the kit MCP entry; OpenCode's per-workspace default is what roots `kit mcp` at each project.
- Changing other hosts' MCP targets or the OpenCode MCP protocol schema.
- Changing package publishing or release versioning.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| OpenCode host target planner | extend | `packages/core/src/host-instructions/targets.ts:176-220` |
| MCP server JSON apply with key path | reuse | `packages/cli/src/commands/host-apply.ts:103-125` |
| CLI host install tests | extend | `packages/cli/src/commands/host.test.ts:1-180` |

## Functional Requirements

- FR-001: `planHostTargets('opencode', 'user', { kitMcp })` includes a `.config/opencode/opencode.json` target with `mode: 'mcp-server'`, `serverId: 'kit'`, `keyPath: ['mcp', 'servers']`, and OpenCode-shaped content `{type: 'local', command: [<kit>, 'mcp'], environment: {PATH}}`.
- FR-002: `planHostTargets('opencode', 'project', { kitMcp })` continues to include `opencode.json` with the same shape; without `kitMcp`, neither scope includes an MCP target.
- FR-003: `kit host install opencode --scope user` applies the target to `<home>/.config/opencode/opencode.json` (creating it if absent, merging `mcp.servers.kit` if present) and `--scope project` keeps writing `<project>/opencode.json`.

## Non-Functional Requirements

- NFR-001: No new dependencies; existing host-instruction architecture and tech-neutrality checks stay green.

## Acceptance Criteria

- ACC-001: User-scope OpenCode planning includes exactly one MCP target at `.config/opencode/opencode.json` whose parsed content is `{type: 'local', command: ['/usr/local/bin/kit', 'mcp'], environment: {PATH: '/usr/bin:/bin'}}` when `kitMcp` is resolved.
- ACC-002: Project-scope OpenCode planning still includes `opencode.json` with the same MCP shape, and both scopes omit the MCP target when `kitMcp` is undefined.
- ACC-003: A CLI install test proves user-scope `kit host install opencode` writes/merges `<home>/.config/opencode/opencode.json` with `mcp.servers.kit` while preserving unrelated config and other servers; project-scope install still writes `<project>/opencode.json`.
- ACC-004: `docs/guides/linking-the-ecosystem.md` and `docs/HOST_INTEGRATIONS.md` describe the OpenCode MCP entry as installed at user and project scope.

## Edge Cases

- An existing OpenCode config with unrelated keys or other `mcp.servers` entries is merged without removing them; a modified `kit` entry is refused unless `--force` is passed.
- When `kit` is not on PATH, the rest of the host install still runs and no MCP target is written.

## Dependencies

- None.

## Risks

- RISK-001 (low): A machine may already carry a manually named OpenCode MCP entry for the kit; the installer writes the canonical `kit` entry and leaves other server entries untouched, as it does for every host config merge.

## Open Questions

- Q-001: None.
