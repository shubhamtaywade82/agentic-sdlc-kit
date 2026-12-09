# Phase 2 implementation plan: Kit state resolution and global configuration

Scope: Agentic SDLC Kit only. Implements the accepted decisions D1 and D2 from `GLOBAL_ENVIRONMENT.md`. Phases 3 to 7
are out of scope here.

Status: plan for review. Every file path and line reference was read on `origin/main` (Kit `1.18.0`).

## 1. Goal

Every piece of Kit machinery state resolves through one function, `kitStateRoot`. The repository then contains only
durable project artifacts by default. `KIT_STATE_DIR` and a global configuration file select the location. Hosts and
the Mods pane find the location through a command, not by re-deriving it.

## 2. What exists today

| Mechanism                        | Where                                                                                                                                                     | Status                                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `kitStateRoot(projectRoot, env)` | `packages/core/src/workflows/state-root.ts`                                                                                                               | Exists. Default `<repo>/.ai-kit`. `KIT_STATE_DIR` relocates to `<dir>/<name>-<hash8>/`.                          |
| Writers that use the resolver    | execution store, orchestrator, journal, last-verify, knowledge store, engineering memory, learning events, routing observations, kit feedback, `kit init` | Exists                                                                                                           |
| Writers that hardcode `.ai-kit`  | listed in section 3                                                                                                                                       | Gap                                                                                                              |
| `kit attach local/global`        | `packages/cli/src/commands/attach.ts`, `attach-store.ts`                                                                                                  | Exists. Hides `.ai-kit`, `.claude`, `docs/specifications`, `docs/plans` through `.git/info/exclude` or symlinks. |
| Global config file               | none                                                                                                                                                      | Gap. Only `~/.config/agentic-sdlc-kit/mcp/servers.json` exists.                                                  |
| State-location command for hosts | none                                                                                                                                                      | Gap                                                                                                              |

## 3. Writers and readers to migrate (P2.1)

Each row becomes a call to `kitStateRoot`. Behaviour is unchanged when `KIT_STATE_DIR` is unset.

| File                                                                        | Current path                                         | Notes                                                                                                                   |
| --------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/learning/memory-store.ts` (lines 82, 99)                 | `<repo>/.ai-kit/<MEMORY_FILE>`                       | Learning memory                                                                                                         |
| `packages/core/src/learning/experience-collector.ts` (lines 98, 115)        | `<repo>/.ai-kit/<EXPERIENCES_FILE>`                  | Experience records                                                                                                      |
| `packages/core/src/code-intelligence/snapshot-store.ts` (line 26)           | `<repo>/.ai-kit/runs`                                | Impact snapshots. The Mods pane reads this path.                                                                        |
| `packages/core/src/workflows/application/persistence.ts` (lines 29, 64)     | `<repo>/.ai-kit/<STATE_FILE>`                        | Application workflow state                                                                                              |
| `packages/core/src/context/project-context.ts` (line 57)                    | `<repo>/.ai-kit/state/last-verify.json`              | Reader. Its writer already uses the resolver, so the two disagree when `KIT_STATE_DIR` is set. Fix first.               |
| `packages/cli/src/application/external-mcp/execution-recorder.ts` (line 16) | `<repo>/.ai-kit/state/external-mcp/executions.jsonl` | Approval spend ledger. Already joined to the project root, so there is no relative-path bug: this is a relocation only. |
| `packages/cli/src/application/external-mcp/ledger-lock.ts` (line 35)        | `<repo>/.ai-kit/state/external-mcp/spend.lock`       | Lock for the spend check. Already joined to the project root; relocation only.                                          |
| `packages/cli/src/commands/skills-install.ts` (line 151)                    | `<target>/.ai-kit/skills-manifest.json`              | Install record. Moves to state.                                                                                         |
| `packages/cli/src/commands/learning.ts` (line 102)                          | legacy `memory.json` read                            | Keep as the one-release migration read                                                                                  |

Additional rule: `project.yml`, the constitution, specifications and plans stay in the repository, as the state-root
comment already states. They are not relocated.

### Acceptance for P2.1

- **AK-8:** a test fails if a `'.ai-kit'` string literal appears in `packages/core/src` or `packages/cli/src` outside
  an explicit allow-list. The allow-list holds the `project.yml` paths, `state-root.ts`, and the legacy read.
- **AK-8b:** with `KIT_STATE_DIR` set to a temporary directory, a feature run, a memory write, an experience record,
  an impact snapshot and a verification record create no path under `<repo>/.ai-kit` except `project.yml`.
- The `last-verify.json` reader and writer resolve to the same file in both modes.

## 4. Global configuration (P2.2)

- File: `$XDG_CONFIG_HOME/agentic-sdlc-kit/config.yml`, falling back to `~/.config/agentic-sdlc-kit/config.yml`. Reuse
  the base-directory logic in `packages/cli/src/application/external-mcp/user-registry.ts`.
- Schema: `GlobalConfigSchema` in `packages/contracts`, with `.strict()`. Phase 2 adds one key, `stateDir`, an
  absolute path. Other keys wait for the phases that need them (YAGNI).
- Resolution order for the state root: `KIT_STATE_DIR` environment variable, then `stateDir` in the global file,
  then the repository-local default `<repo>/.ai-kit`.
- The resolver returns the value and its source. `kit doctor` prints both (AK-4).
- Invalid or relative values fail closed, as `kitStateRoot` already does for a relative `KIT_STATE_DIR`.

### Acceptance for P2.2

- **AK-4:** `kit doctor` prints the state root and its source (`env`, `global-config` or `default`).
- **AK-5 (state part):** the environment variable overrides the global file, and the global file overrides the default.
  A missing global file changes nothing.

## 5. State-root command for hosts and the Mods pane (P2.3)

- `kit state-root --json` prints `{ "projectRoot", "stateRoot", "projectId", "source" }`.
- `projectId` is the same `<name>-<hash8>` value that `kitStateRoot` uses, so a host never recomputes it.
- The Mods pane (phase 5) calls this command, or reads the same fields from `kit doctor --json`, to locate snapshots.
  If the Kit is not on `PATH`, the pane falls back to the repository-local path and says so.

### Acceptance for P2.3

- **AK-9:** the command's `stateRoot` equals the directory that the snapshot store wrote to, for the same project,
  in both the default and `KIT_STATE_DIR` modes.

## 6. Repository hygiene (P2.4)

- `kit doctor` reports project-local state that is not hidden: it lists the paths from section 3 that exist under the
  repository and are neither ignored nor attached. It uses `isIgnored` and `statusLeaks` from `attach-git.ts`. It
  suggests `kit attach global`.
- `kit init` does not run `kit attach`. Attaching changes files, so it requires an explicit command.
- No `.gitignore` writes.

### Acceptance for P2.4

- **AK-3:** after a feature run and a verified run in a repository where the state is in the global store, `git status`
  shows nothing. Before attaching, `kit doctor` lists the exposed paths.

## 7. Attach scope (P2.5)

Current conflict. `kit attach` manages `docs/specifications` and `docs/plans` [verified in `attach.ts`]. The spec
requires those to stay committed when the team shares them. `kit feature <id> run` (Mode 1) needs committed artifacts,
and it refuses to run while attached.

Decided and implemented:

- `MANAGED_PATHS` is the machinery paths: `.ai-kit/state`, `.ai-kit/runs` and `.ai-kit/journal`, plus two additions.
  `.ai-kit/worktrees` holds the Mode 1 checkouts, and AK-3 needs git status clean after a run. `.ai-kit/keys` holds the
  agent session key, which must never be committed. Both were missing from the draft list.
- `docs/specifications`, `docs/plans` and `.ai-kit/project.yml` stay tracked. Attach also no longer refuses when those
  are tracked, which the old list did for `.ai-kit`.
- The install records and audit output that attach does not hide are reported by the doctor hygiene row (P2.4), not
  hidden. Those are files, and attach links directories only.

Migration: an existing attached repository keeps working. `kit attach status` reports the old managed paths that are
still linked, and `kit attach detach` removes them.

### Acceptance for P2.5

- **AK-10:** after `kit attach global`, `kit feature <id> run` completes, and the specification and plan files are
  tracked by Git.

## 8. Migration window

- Read fallback for one release: if the new state root holds no file, read the same file under `<repo>/.ai-kit` and
  report it through `kit doctor`.
- Writes go only to the new root.
- The default flips to the global store only after the fallback window and the attach change ship. Until then the
  default stays repository-local, which avoids breaking current users.

## 9. Verification before implementation

These claims are not yet checked. Each one is needed by a later phase:

1. Claude Code user-scope MCP configuration: file location and format. [phase 3]
2. Cursor reads `~/.cursor/mcp.json` for user-scope MCP servers. [phase 3]
3. Cursor's user-level rules are configured in the settings UI, not a file. [phase 3]
4. Every `rfe_*` tool accepts a repository identifier, so no call depends on the working directory. [phase 4]
5. Two processes writing the RFE cache concurrently fail without WAL and busy timeout. Reproduce before fixing. [phase 4]

## 10. Sequence and pull requests

1. P2.1: resolver adoption, the `last-verify` fix, the external-MCP ledger and lock adoption, and the architecture and relocation tests. An earlier draft called the external-MCP paths a relative-path bug; they were not. No behaviour
   change by default.
2. P2.2: global configuration and the resolver's source reporting.
3. P2.3: `kit state-root --json`.
4. P2.4: `kit doctor` hygiene report.
5. P2.5: attach scope narrowing and the migration notes.

Each step is a separate pull request with `pnpm run verify` passing, and a test for each acceptance criterion above.

## 11. Risks

- Shared global store: two repositories with the same basename use the same prefix. The hash separates them, but a
  full hash would make collisions impossible. Decide whether 8 hex characters is enough (recommended: use 16).
- Relocating state changes where crash recovery looks for a run. Test an interrupted run after the move.
- Existing repositories have state in `.ai-kit/state` that is already committed. The migration must not delete it.
