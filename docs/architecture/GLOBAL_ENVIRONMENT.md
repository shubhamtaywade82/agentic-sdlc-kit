# Global Agentic Development Environment: architecture specification

Status: draft for review. Cross-repository. Owned by the Agentic SDLC Kit, which is the orchestrator.

Verified against the default branches on 2026-12-07: Kit `1.18.0` (`ad693c4`), RFE `7e080aa`, CI Agent `8ff7d39`
(`ci-agent-v0.4.4`), Agentic Mods `ecf8d98`.

Every statement is tagged:

- **[verified]**: read in the code or observed by running the command.
- **[proposed]**: target behaviour, not yet implemented.
- **[to-verify]**: plausible, but not checked. Verify before relying on it.

## 1. Contract

The global environment owns tooling, intelligence, workflows and execution. The application repository owns
application code, project-specific engineering decisions and optional configuration. No application repository
should need a package, plugin or cache from the agentic tooling. [proposed]

| Responsibility                | Location                                             | Behaviour                                                   |
| ----------------------------- | ---------------------------------------------------- | ----------------------------------------------------------- |
| Kit CLI and runtime           | Global install                                       | Installed and updated once per machine                      |
| RFE MCP server                | Global install                                       | Resolves the active repository on each request              |
| Agentic Mods                  | Global host plugin                                   | Uses the active project's context                           |
| CI Agent                      | GitHub reusable workflow or action                   | Independent of any local installation                       |
| MCP server registry           | Global                                               | Shared across projects; already exists [verified]           |
| Global defaults and policies  | Global                                               | One centrally managed source; does not exist yet [verified] |
| Project configuration         | `.ai-kit/project.yml`                                | Small and project-specific                                  |
| Temporary runtime state       | Global state directory, or project-local and ignored | Not committed by default                                    |
| Durable engineering decisions | Project repository                                   | Versioned when the team intends to share them               |
| Host configuration            | User scope                                           | Project scope only when requested explicitly                |

Precedence, highest first: runtime-discovered facts, project configuration, global defaults. Host configuration
controls host behaviour only. It must not override engineering safety policy. [proposed]

## 2. Current state of the application repository [verified]

Running `kit inspect`, `kit init`, `kit codeintel setup` and `kit host install all` in a fresh Rails repository writes:

| Path                                                           | Class                         | Written by                    | Committed by default? |
| -------------------------------------------------------------- | ----------------------------- | ----------------------------- | --------------------- |
| `.ai-kit/project.yml`                                          | Durable project configuration | `kit init`, `kit codeintel setup` | Yes, intended         |
| `.ai-kit/constitution/rules/`                                  | Durable engineering rules     | `kit rules`, `kit onboard`    | Yes, intended         |
| `.ai-kit/skills-manifest.json`                                 | Install record                | `kit skills`                  | To decide (D1)        |
| `.ai-kit/state/feature-runs/`                                  | Ephemeral run state           | `kit feature`                 | No                    |
| `.ai-kit/state/application-workflow.json`                      | Ephemeral run state           | application workflow          | No                    |
| `.ai-kit/state/orchestrations/`                                | Ephemeral run state           | agent orchestrator            | No                    |
| `.ai-kit/state/memory.json`, `experiences.json`                | Learning state                | `kit memory`, `kit evolve`    | No                    |
| `.ai-kit/journal/feature-runs/`                                | Audit evidence                | `kit journal`                 | Team decision (D1)    |
| `.ai-kit/runs/<run-id>/code-intelligence/impact-analysis.json` | Ephemeral impact snapshot     | snapshot store                | No                    |
| `docs/specifications/features/<ID>/SPEC.md`                    | Durable specification         | `kit feature`                 | Yes, intended         |
| `docs/plans/<ID>/plan.json`                                    | Durable plan                  | `kit feature`                 | Yes, intended         |

Ephemeral rows are not ignored by default. Two mechanisms already exist to keep them out of Git, and neither is
the default:

- `kit attach local` hides the working paths through `.git/info/exclude`, after proving they are invisible to Git.
- `kit attach global` moves them into a store outside the repository and links them back. The default store is
  `~/.agentic-sdlc/projects`. [verified in `packages/cli/src/commands/attach.ts`]
- `KIT_STATE_DIR` relocates the machinery state to `<KIT_STATE_DIR>/<name>-<hash>/`. It is an environment variable,
  not a setting in any file. [verified in `packages/core/src/workflows/state-root.ts`]

No code writes `.gitignore`. [verified]

Host files written into the repository by default, from a dry run of `kit host install all --dir .`:

- `cursor`: `.cursor/rules/sdlc.mdc` and `.cursor/mcp.json`, at project scope by default.
- `aider`: `CONVENTIONS.md`, at project scope by default.
- `claude-code`, `codex`, `agy`, `gemini`: user scope, in the home directory.

The `.cursor/mcp.json` and `.mcp.json` entries hold absolute paths to the machine's `kit`, `PATH` and
`XDG_CONFIG_HOME`. [verified]

## 3. Project state separation

[proposed] Durable and ephemeral data must be separated explicitly. Blanket ignoring `.ai-kit/` is wrong, because
`project.yml` and the constitution are intended to be shared.

- **Durable, versioned:** `.ai-kit/project.yml`, `.ai-kit/constitution/`, `docs/specifications/`, `docs/plans/`.
- **Ephemeral, local:** run state, learning state, impact snapshots and the skills manifest. They move to a global
  state directory under D1 below.
- **Audit evidence:** the journal is local by default. A team that needs an evidence trail exports it deliberately.

## 4. Configuration hierarchy

Resolution order: global defaults, then project overrides in `.ai-kit/project.yml`, then runtime facts.

- Global defaults live in `~/.config/agentic-sdlc-kit/config.yml`. [proposed] Today only
  `~/.config/agentic-sdlc-kit/mcp/servers.json` exists [verified]. When the file is absent, built-in defaults apply,
  so no migration is needed for existing users.
- `kit doctor` must report, for every setting, the source it came from. [proposed]
- Safety policy (test gates, verification commands, guards) can be strengthened by a project but never weakened by
  host or global settings. [proposed]

## 5. Repository specifications

### 5.1 agentic-sdlc-kit (orchestrator)

**Current [verified]**

- `kit workflow` does not exist. The feature workflow is `kit feature <ID> start`.
- `kit codeintel setup` runs `kit init` when no profile exists, then adds `codeIntelligence` and
  `reuseDecisions.required: true` for Rails. Setup keeps an existing `codeIntelligence` section unchanged.
- A mixed Rails and Node repository resolves Rails verification and code intelligence. Test and lint run the Rails
  commands first, then the Node commands. [PR #195]
- Host installs follow the defaults in section 2.
- The MCP server registry is global. No other global configuration exists.
- A state-root resolver exists (`kitStateRoot`). It is used by the newer writers: the agent execution store, the
  orchestrator, the journal, the constitution's last-verify record, the knowledge store, the engineering memory,
  the learning events, the routing observations and the kit feedback. [verified]
- Some machinery state still hardcodes `.ai-kit` and ignores `KIT_STATE_DIR`: the learning memory
  (`memory-store.ts`), the experience collector, the impact snapshot store (`snapshot-store.ts`), the application
  workflow state (`application/persistence.ts`), the external-MCP execution log and spend lock, and the reader for
  `last-verify.json` in `project-context.ts`. The reader and writer of `last-verify.json` therefore disagree when
  `KIT_STATE_DIR` is set. [verified]

**Target [proposed]**

- A global configuration resolver implementing section 4, with `kit doctor` reporting the source of each setting.
- Durable and ephemeral state separated as in section 3. Ephemeral state moves under the global state directory,
  keyed by a stable project identifier derived from the Git root (D1).
- `kit host install all` defaults to user scope wherever the host has a user-level surface. Cursor's rules and
  Aider's `CONVENTIONS.md` stay project-scoped and opt-in, because Cursor's user-level rules live in its settings
  UI rather than a file the Kit can write. [to-verify]
- Host MCP configuration in committed files uses a portable command name. Machine paths move to user-scope host
  configuration, which is not committed. The user-scope locations for each host must be verified before
  implementation. [to-verify]

**Migration**

1. Add the resolver. With no global file, behaviour is unchanged.
2. Move ephemeral state behind an explicit path function. Read the old location for one release.
3. Change host defaults. Print a notice for one release that names the files no longer written.
4. Add `.gitignore` guidance to `kit init`. Do not write to `.gitignore` without consent.

**Acceptance criteria**

- AK-1: `kit host install all` in a fresh repository writes no file inside the repository.
- AK-2: No committed file produced by `kit` contains an absolute path.
- AK-3: After `kit feature <ID> start` and a verified run, `git status` shows no ephemeral state.
- AK-4: `kit doctor` reports the source of each resolved setting.
- AK-5: A project override changes a setting, and a host setting cannot weaken a safety gate.
- AK-6: `kit codeintel setup` works in a repository with no `.ai-kit/`.
- AK-7: The mixed Rails and Node profile keeps Rails code intelligence and Rails test commands. [covered by PR #195]

### 5.2 rails-flow-explorer (code intelligence)

**Current [verified]**

- Repository precedence: `--repo`, then `RFE_DEFAULT_REPO`, then the working directory. The Kit passes the project root
  through `discoverProject` on each call.
- The cache is in `$XDG_CACHE_HOME/rails-flow-explorer/explorer.db`, not in the repository.
- The SQLite database sets only `PRAGMA user_version`. It sets no `journal_mode` (WAL) and no `busy_timeout`, so
  concurrent writers can fail with `SQLITE_BUSY`. This is the concurrency risk.
- `rfe-mcp --check` verifies Prism (PR #16). `rfe_health` does not report caller-verification status.
- The installer replaces only an earlier RFE installation (PR #16).
- Not published to npm. The package is MIT-licensed. Publishing needs an npm credential.

**Target [proposed]**

- Global service: installed once, with a version the Kit checks.
- Each request resolves its repository explicitly. The request carries the repository identifier, so no call relies
  on the process working directory. [to-verify: whether every `rfe_*` tool takes a repository identifier]
- Concurrency: WAL mode and a busy timeout, with cache rows keyed by repository and revision.
- `rfe_health` reports `caller_verification` (available or unavailable, with the reason) and the provider state.

**Acceptance criteria**

- RFE-1: Two repositories queried in parallel return only their own symbols.
- RFE-2: Concurrent writes from two processes do not fail with `SQLITE_BUSY`.
- RFE-3: No file is written inside the repository.
- RFE-4: `rfe_health` reports Prism availability.
- RFE-5: The installer refuses any destination it did not create.

### 5.3 agentic-mods (host UI)

**Current [verified]**

- The pane reads `.ai-kit/project.yml` to decide whether RFE is enabled.
- The pane reads snapshots from `.ai-kit/runs/<run-id>/code-intelligence/impact-analysis.json`. The Kit's snapshot
  store writes the same path, so the two match.
- Modes: `auto`, `manual` and `off`.
- The tool-call trigger recognises `rfe_*` names and the nine `kit_code_*` tools that answer from RFE (PR #23).
- The `rails` preset lists 14 mods, including `rfe-explorer` (PR #22).
- Installed as a Claude Code plugin.

**Target [proposed]**

- The pane resolves the project from the session's working directory. It needs no project-local plugin.
- The pane reads snapshots from the global state directory, keyed by project. Decision D2 selects the mechanism.
- The pane displays the revision of the snapshot and warns when it does not match the checkout.

**Acceptance criteria**

- AM-1: The pane works in a repository with no `.ai-kit/` directory, when a snapshot exists in the global state.
- AM-2: The pane refuses to show a snapshot for a different revision.
- AM-3: Each mode behaves as documented.
- AM-4: A headless host test opens and refreshes the pane. This test does not exist yet.

### 5.4 ci-agent (independent verification)

**Current [verified]**

- Reusable publish workflow and action. Consumers reference a version.
- Ruby detection: `Gemfile`, `Gemfile.lock` and `spec/spec_helper.rb` select `bundle exec rspec`. `Gemfile`,
  `Gemfile.lock` and `Rakefile` select `bundle exec rake test`. A default Rails Minitest layout is therefore already
  recognised. It runs `rake test`, not `bin/rails test`. [verified with the built detector]
- Mixed roots: the Node adapter is evaluated first, and a test requires that precedence. A mixed Rails and Node
  repository is classified as Node unless the manifest overrides it.
- `dataPolicy.sendSourceToCloud` defaults to `false` (PR #52).
- Published as GitHub release `ci-agent-v0.4.4`. npm publication is blocked: the trusted-publisher setting does not
  match for these packages, so the publish job fails with `ENEEDAUTH`.
- A repository must contain its own workflow file. A global installation cannot replace GitHub's execution.

**Target [proposed]**

- Explicit toolchain selection in the manifest, for example `project.type: rails` with `toolchain.adapter:
ruby-bundler`, so a Rails application with a frontend is verified as Rails. Decision D3 selects the precedence.
- A reusable Rails workflow, referenced by version, with PostgreSQL and Redis service examples.
- npm publication succeeds through trusted publishing, or the publish path is documented as manual.

**Acceptance criteria**

- CI-1: A declared `ruby-bundler` toolchain runs the Rails tests for a mixed repository.
- CI-2: The default manifest keeps source sharing off.
- CI-3: A fixture repository consumes the reusable workflow at a pinned version.
- CI-4: The npm publish job succeeds on a release.

### 5.5 Host integrations (cross-repository)

| Host        | Instructions             | MCP                                     | Current default scope    | Target default scope                          |
| ----------- | ------------------------ | --------------------------------------- | ------------------------ | --------------------------------------------- |
| Claude Code | Commands and skill       | `.mcp.json` at project scope [verified] | User                     | User; MCP in user-scope config [to-verify]    |
| Cursor      | `.cursor/rules/sdlc.mdc` | `.cursor/mcp.json` [verified]           | Project                  | Rules: project, opt-in; MCP: user [to-verify] |
| Codex       | `AGENTS.md` block        | None                                    | User                     | User                                          |
| AGY         | Skill                    | None [verified]                         | User                     | User; MCP to verify                           |
| Gemini CLI  | `GEMINI.md` block        | None                                    | User                     | User; MCP to verify                           |
| Aider       | `CONVENTIONS.md`         | None                                    | Project                  | Project only when requested                   |
| OpenCode    | None                     | None                                    | Not supported [verified] | Support with conformance tests                |

## 6. Phase plan

The phases match the implementation sequence agreed in the review:

1. This specification, reviewed and accepted.
2. Kit: global configuration resolver and state separation (sections 4 and 3).
3. Kit: portable host integration and installation scopes (section 5.5).
4. RFE: global service lifecycle, repository isolation and health (section 5.2).
5. Mods: project-independent integration (section 5.3).
6. CI Agent: reusable workflow and Rails detection (section 5.4).
7. Multi-repository end-to-end acceptance (section 7).

## 7. Multi-repository acceptance scenario

One pinned Rails fixture with a frontend, RSpec and Minitest variants, and a `.rubocop.yml` variant:

1. Install the global components from released versions.
2. In a clean clone, run `kit doctor`, `kit inspect .`, `kit codeintel setup`. Nothing is installed into the repository.
3. Start a feature in Claude Code, Cursor and AGY. Discovery runs through `kit_code_context`, and the Reuse Decisions
   check passes only with evidence rows.
4. The implementation is verified by the Rails commands and the frontend commands.
5. The Mods pane shows the snapshot for the current revision.
6. CI Agent reviews the pull request through the reusable workflow.
7. `git status` shows no ephemeral state at any point.

## 8. Open decisions

**Status: decisions D1 to D5 accepted as recommended.** The phase-2 implementation plan is in
`GLOBAL_ENVIRONMENT-PHASE-2.md`.

- **D1, durable versus ephemeral state. Accepted: Option B.** Ephemeral state lives outside the repository. Most of
  it is already addressable through `KIT_STATE_DIR` and `kit attach global`. Phase 2 makes that the single path for
  all writers and makes the global store the default. The journal stays out of the repository, and export is explicit.
- **D2, how the pane obtains snapshots. Accepted: Option A.** The pane reads the global state directly, keyed by
  project. The key comes from `kit state-root --json`, so the hash algorithm is not duplicated in Mods.
- **D3, mixed-root precedence in CI Agent. Accepted: Option B.** Rails wins when `ruby-bundler` signals are present,
  and an explicit `toolchain` key overrides both.
- **D4, MCP command for committed host files. Accepted: Option B.** Machine paths go only in user-scope host
  configuration. Committed files either omit MCP or use a bare `kit`, and the docs state the `PATH` dependency.
- **D5, default scope for Cursor and Aider. Accepted, with the correction in section 5.1.** User scope wherever the
  host has a user-level surface. Project scope is opt-in for the rules and conventions files.

## 9. Known limits

- Static analysis cannot resolve dynamic dispatch, `send` or metaprogramming. The Mods pane and the RFE answers
  must state this. [verified in the RFE acceptance report]
- The caller-verification evidence in the acceptance report was measured on an earlier revision. It must be
  regenerated before it is cited as current.
- Execution isolation for verification commands is not implemented. Until it is, use trusted repositories and
  deliberately scoped credentials.
