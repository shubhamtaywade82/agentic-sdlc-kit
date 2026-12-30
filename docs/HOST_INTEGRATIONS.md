# Host Tool Integration Guide

This guide details how to install, configure, and use the **Agentic SDLC Kit** across AI coding assistants and environments: **Claude Code**, **Cursor / Cursor CLI**, **Antigravity (AGY)**, **Gemini CLI**, **Codex**, **OpenCode**, **Aider**, and **CI/CD pipelines**.

---

## 1. CLI Setup (Prerequisite)

Before integrating with any host tool, ensure the `kit` CLI is available:

### Option A: Install via NPM (Recommended)

```bash
# Global installation
npm install -g @agentic-sdlc-kit/cli
# or with pnpm:
pnpm add -g @agentic-sdlc-kit/cli

# Verify installation
kit --version
kit doctor
```

### Option B: Build from Source (For Contributors)

```bash
# In the agentic-sdlc-kit directory:
pnpm install --frozen-lockfile
pnpm run build
pnpm add -g ./packages/cli

# Verify installation
kit --version
kit doctor
```

---

## 2. Claude Code Integration

Claude Code is the primary supported host runtime with native runtime plugin (Mod) support.

### Step 1: Install Runtime Guard Plugins

The kit ships six Claude Code plugins in the kit repository's `plugins/` directory: four Mods (`sdlc-guard`, `secret-guard`, `model-router`, `run-observer`) and two classic command-hook plugins (`stop-gate`, `session-brief`). Claude Code runs their hooks only after it loads them.

- **Let the kit activate them (default).** `kit host install claude-code` runs the Claude Code marketplace commands for you at the chosen `--scope` (`project` or `user`), right after writing the instruction files: it adds the marketplace once, then installs each of the six plugins:

  ```bash
  claude plugin marketplace add <kit marketplace dir> --scope <scope> --json
  claude plugin install sdlc-guard@agentic-sdlc-kit --scope <scope> --json
  # likewise secret-guard, model-router, run-observer, stop-gate, session-brief
  ```

  A plugin that fails to install does not stop the others; the install names the plugins that are active and why the rest failed. Tool calls are policy-checked only while `sdlc-guard` is active.

  `<kit marketplace dir>` is the kit repository root (or the CLI package's `dist/` directory when installed from npm), which contains `.claude-plugin/marketplace.json` with relative plugin sources. The install reports `active` when all six are installed, or `inactive` with the failures (and a stderr warning); pass `--no-guard` to skip activation when your host manages plugins itself. With `--scope project`, Claude Code writes the workspace's `.claude/settings.json` (`extraKnownMarketplaces` holds the ABSOLUTE marketplace directory path, plus `enabledPlugins`), while the install itself is recorded per user under `~/.claude`; each teammate who clones the repository must run `kit host install claude-code` once. Interactive Claude Code sessions were not separately tested; the conformance job drives headless `claude -p`.

- **Install them from the kit's marketplace by hand.** The kit repository is a Claude Code marketplace (`.claude-plugin/marketplace.json`):

  ```bash
  claude plugin marketplace add /path/to/agentic-sdlc-kit
  claude plugin install sdlc-guard@agentic-sdlc-kit --scope project   # likewise secret-guard, model-router, run-observer, stop-gate, session-brief
  ```

  `--scope project` turns the plugin on for the repository, and each collaborator still runs the install once per clone. Claude Code reads a project's `.claude/settings.json` from the directory the session starts in (its settings documentation), so a project-scope install reaches sessions started at the repository root: a session started in a subdirectory loaded none of the six on 2.1.358 (headless). `--scope user` turns it on for all your projects, subdirectories included (see [Zero-footprint setup](#zero-footprint-setup)).

- **Load them for one session** with `--plugin-dir`, once per plugin. This also works headless (`claude -p`):

  ```bash
  claude --plugin-dir /path/to/agentic-sdlc-kit/plugins/sdlc-guard \
         --plugin-dir /path/to/agentic-sdlc-kit/plugins/secret-guard
  ```

`kit install --profile full-sdlc` (and `--profile runtime`) also links the four plugins into your project's `.claude/plugins/` directory. **That link does not activate them**: Claude Code does not scan a project's `.claude/plugins/` directory (Claude Code docs, [Plugins shared through a repository](https://code.claude.com/docs/en/plugins/loading)). The installer validates each plugin's hooks path before linking, so it never links a broken plugin (an incomplete plugin directory produces an explicit warning and links nothing).

The kit's CI validates the plugin manifests, and its `claude-code conformance` job runs the default `kit host install claude-code` (which activates the six plugins via `claude plugin install`) into a headless Claude Code session and checks that all six load without plugin errors, that the `session-brief` context reaches the model with the first prompt, and that the `sdlc-guard` hook refuses six destructive or kit-protecting calls while an ordinary write still lands.

The plugins are Claude Code Mods (Claude Code v2.1.287 or later; see https://code.claude.com/docs/en/plugins/mods). Each follows the Mods contract that `claude plugin validate` checks — and CI runs that validation on every push (`mods (claude plugin validate)` job in `.github/workflows/ci.yml`):

- Claude Code loads `.ts` hooks modules directly — no build step — so the
  plugins load straight from a fresh clone of the kit repository;
- the hooks module graph is self-contained: it imports its own files by
  relative path plus the `claude-code` bare import for types — no workspace
  packages, no `node:` builtins (the plugins vendor their policy types and
  the secret detector locally);
- `register` is exported as a top-level function declaration;
- `turn.step` (a streaming event) uses the `async function*` generator form
  delegating with `const result = yield* next(e)`;
- the event shapes match the real host: `tool.call` carries tool arguments
  as fields of the event, `tool.check` answers `{ decision, reason }`, and
  every gating registration chains `.catch` so an error is handled
  explicitly: safety hooks (`sdlc-guard`, `secret-guard`) refuse the action
  (fail closed), while routing and telemetry hooks (`model-router`,
  `run-observer`) fall back to pass-through so a non-safety bug never blocks
  the agent;
- every `$.state` reference uses `{ plugin, key }` literals and is named in
  the plugin's type contract (`contract.d.ts`, declared via the `types`
  field of `.claude-plugin/plugin.json`).

### Step 2: How Claude Code Uses the Kit

- **Tool Interception**: Once the guard plugins are loaded (Step 1), when Claude Code attempts tool calls (e.g. bash commands or file writes), `sdlc-guard` stops destructive commands and `secret-guard` redacts API keys. Note the boundary: `secret-guard` scans Write/Edit/NotebookEdit content and git commit/push scope — a shell-redirect write (`echo $TOKEN > .env.prod`) is **not** write-scanned (it is caught at commit/push, or never if the file stays untracked); see the plugin README's "What is NOT here yet".
- **Available Slash Commands**: After running `kit host install claude-code` (see [One-time host setup](#one-time-host-setup-kit-host)), Claude Code has native slash commands for driving SDLC workflows:
  - `/kit-feature <TICKET-ID> <story text / acceptance criteria>`: Guides spec/plan authoring and loops the Red $\to$ Green $\to$ Refactor TDD cycle per task until verified.
  - `/kit-fix <BUG-ID> <expected vs actual behavior>`: Runs regression-first defect repair (failing assertion test first, minimal correction, then verification).
  - `/kit-resume <TICKET-ID>`: Resumes an existing run from its recorded phase.
- **Direct Prompting / Protocol**: Alternatively, in the Claude Code chat session, instruct Claude:
  ```text
  Drive the TDD feature workflow for FEATURE-001: run `kit feature FEATURE-001 start`,
  then loop `kit next --json` until requiredAction is run.completed,
  and finish with `kit journal FEATURE-001 --verify` and `kit verify`.
  ```

---

## 3. Cursor & Cursor CLI Integration

Cursor uses agent instructions, rules, and terminal commands to drive the SDLC engine.

### Step 1: Configure Agent Instructions and Rules

Initialize the repository with `kit`:

```bash
kit init .
```

This generates `.ai-kit/project.yml`. Ensure your project has an `AGENTS.md` (or `.cursor/rules/sdlc.mdc`) with the following prompt instruction:

```markdown
# Agent Instructions

Always follow disciplined SDLC practices using `kit`:

1. Check repository health: `kit doctor`
2. Validate specifications before coding: `kit validate-spec <spec-path>`
3. Validate implementation DAG: `kit validate-plan <plan-path>`
4. Run verification before claiming done: `kit verify`
```

### Step 2: Running Inside Cursor Composer / Agent

Cursor drives the kit through the **host-driven agent protocol**
(ADR-0021): one bounded, machine-readable entry point instead of prose
phase instructions. In Cursor's Agent or Composer prompt:

```
@SPEC.md @PLAN.md Drive this feature with the kit's agent protocol:
loop `kit next --json` until requiredAction is run.completed —
write the failing test / implement / refactor between phases,
then run the nextInvocation it reports. Declare yourself with
KIT_HOST=cursor (or --host cursor) so the execution journal
attributes your actions honestly.
```

The loop is deterministic and bounded — `kit next` reports the next
action, the task's own verification command, and the constraints; the
evidence gate (not the prompt) decides what advances. Finish with
`kit journal <feature-id> --verify` to check the tamper-evident
executed record, and `kit verify` for whole-profile verification
(tests, lints, builds — Cursor runs it in its terminal).

---

## 4. Antigravity (AGY) Integration

In Antigravity IDE and `agy` CLI, agents run bash commands and utilize skills to orchestrate development.

### Step 1: Create an AGY Skill

Create an Antigravity skill in `~/.gemini/skills/agentic-sdlc-kit/SKILL.md`:

```markdown
---
name: agentic-sdlc-kit
description: Use the Agentic SDLC Kit to inspect projects, run TDD feature workflows, fix bugs, and verify changes.
---

# Agentic SDLC Kit Skill

When working on features, bug fixes, or quality verification:

1. Initialize/inspect projects: `kit inspect .` / `kit init .`
2. For new features: `kit validate-spec <path>` then loop the host-driven
   agent protocol (ADR-0021): `kit next --json` → act (write test /
   implement / refactor) → run its `nextInvocation`, until
   `requiredAction` is `run.completed`. Set KIT_HOST=agy so the journal
   attributes actions honestly.
3. For bug fixes: `kit fix BUG-NNN <phase>`, the same evidence-gated engine as
   `kit feature` (the regression test must fail as an assertion first).
4. Before completing any turn with code changes, run: `kit verify`
5. After a run: `kit journal <feature-id> --verify` (tamper-evident record)
```

### Step 2: Autonomous Agent Workflows

Antigravity subagents can be tasked with:

```
Inspect this repository with `kit inspect .`, scaffold a new profile, and run `kit verify`.
```

---

## 5. CI/CD Integration (GitHub Actions)

Add deterministic verification as a required pull request status check:

```yaml
# .github/workflows/sdlc-verify.yml
name: SDLC Verification
on: [push, pull_request]

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 12.21.0
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: 'pnpm'
      - run: pnpm install --frozen-lockfile
      - run: pnpm run build
      - name: Run Deterministic SDLC Verification
        run: pnpm exec kit verify
```

---

## 6. Summary of Host Capabilities

| Host Environment        | Configuration File            | Primary Interaction                     | Active Guards                                                |
| :---------------------- | :---------------------------- | :-------------------------------------- | :----------------------------------------------------------- |
| **Claude Code**         | `kit host install claude-code` (Step 1) | CLI via Bash tool & Native Hooks        | `sdlc-guard`, `secret-guard`, `model-router`, `run-observer`, `stop-gate`, `session-brief` |
| **Cursor / Cursor CLI** | `.cursor/rules/`, `AGENTS.md` | Terminal execution via Agent / Composer | Pre-commit / Terminal verification                           |
| **Antigravity (AGY)**   | `~/.gemini/skills/`           | Agent `run_command` tool calls          | Deterministic `kit verify` gating                            |
| **GitHub Actions**      | `.github/workflows/`          | Subprocess CI gate on PRs               | Blocks non-compliant PR merges                               |

## Host status: what is and is not verified

`kit host install <host>` writes the files below (from `planHostTargets`). "Install tested" means the
kit's own CLI tests cover writing, idempotence and refusing to overwrite edits. "Driven by the real
host in CI" is claimed only with a scripted model, for Claude Code, OpenCode, Codex, Antigravity, Gemini CLI
and Aider: those jobs start the
vendor's CLI against the installed files and replay fixed tool calls, so they prove the host and the
kit, not each vendor's model following the procedure. The Tier C conformance suite runs the golden
trace through the kit's own CLI driver, so it proves the protocol.

| Host | Instruction surface (default scope) | MCP config written | Runtime hooks (Tier A) | Install tested | Driven by the real host in CI |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Claude Code | `.claude/commands/kit-*.md`, `.claude/skills/agentic-sdlc-kit/` (user) | project `.mcp.json` | Yes (Mods: `sdlc-guard`, `secret-guard`, `model-router`, `run-observer`; classic hooks: `stop-gate`, `session-brief`) | Yes | Scripted model only (`claude-code conformance` job: real Claude Code and kit, replayed tool calls, all six plugins activated by `kit host install claude-code`) |
| Codex | `~/.codex/AGENTS.md` block (user) | No | No | Yes | Scripted model only (`codex conformance` job: real Codex and kit, replayed Responses API tool calls, installs the managed block and confirms it reaches the model) |
| Cursor | `.cursor/rules/sdlc.mdc` (project) | `.cursor/mcp.json` | No | Yes | No |
| Antigravity (AGY) | `~/.gemini/skills/agentic-sdlc-kit/` (user) | Yes | No | Yes | Scripted model only (`agy conformance` job: real agy and kit, the skill loads and the kit MCP server answers a tool call) |
| Gemini CLI | `~/.gemini/GEMINI.md` block (user) | `.gemini/settings.json` | No | Yes | Scripted model only (`gemini conformance` job: real Gemini CLI and kit, the block reaches the model and the kit MCP server answers a tool call) |
| OpenCode | `~/.config/opencode/AGENTS.md` block + `commands/kit-*.md` (user) | user `~/.config/opencode/opencode.json`; project `opencode.json` | Yes (`sdlc-guard` as an OpenCode plugin, `.opencode/plugin/kit-guard.ts`, which loads on OpenCode 1.x and 2.x; refuses what Claude Code would ask about; declares `KIT_HOST=opencode` for the shells the agent starts) | Yes | Scripted model only (`opencode conformance` job: real OpenCode 1.19.6 and kit, replayed tool calls; not in CI for 2.x: on 2.6.4 (npm `@opencode/cli`) the guard plugin and `KIT_HOST` were run by hand with the same scripted model and the kit MCP server connects, while the kit commands and the golden task were not run, because the runner does not drive 2.x yet, see its README) |
| Aider | `CONVENTIONS.md` block (project) | No | No | Yes | Scripted model only (`aider conformance` job: real Aider, confirms the `CONVENTIONS.md` block reaches the model) |

Without hooks the kit cannot stop an agent editing files outside the loop. It can still refuse a
`completed` feature without a valid evidence chain (ADR-0021).

Every host — regardless of tier — drives the same protocol:

```bash
kit next --json                     # the next action, bounded and machine-readable
kit journal <feature-id> --verify   # the tamper-evident executed record
```

Hosts without hook surfaces (Cursor, AGY, CI) are Tier C
(ADR-0021): the kit cannot intercept their tool calls, but the
evidence gate still refuses completion without a valid
Red → Green → Refactor chain. Parity is a tested claim — the Tier C
conformance suite (`packages/testing/src/conformance/tier-c.ts`)
defines the golden trace every host must reproduce.

---

## Zero-footprint setup

**Plugins at user scope.** The kit repo is a Claude Code marketplace
(`.claude-plugin/marketplace.json`):

```bash
claude plugin marketplace add <path-to-kit-clone>
claude plugin install sdlc-guard@agentic-sdlc-kit --scope user   # likewise secret-guard, model-router, run-observer, stop-gate, session-brief
```

**Generated machinery without tracking.** `kit attach local|global|status|detach`
hides `.ai-kit/state`, `.ai-kit/runs`, `.ai-kit/journal`, `.ai-kit/worktrees` and
`.ai-kit/keys` through `.git/info/exclude`, and refuses to succeed unless git cannot
see them. `global` symlinks them into `$KIT_ATTACH_HOME` (default
`~/.agentic-sdlc/projects`). Project-owned files stay tracked: `.ai-kit/project.yml`,
the constitution, `docs/specifications` and `docs/plans`. Mode 1 runs from a commit
while attached. A repository attached under the previous layout keeps working:
`kit attach status` lists its legacy links, and `kit attach detach` unlinks them and
restores their content into the repository.

**Machinery elsewhere.** Run state, the journal, agent execution/orchestration
records, and the `state/` and `reports/` directories can live outside the
repository, under `<parent>/<repo>-<hash>/`. The parent is chosen in this order:

1. `KIT_STATE_DIR=/abs/path` in the environment.
2. `stateDir: /abs/path` in `$XDG_CONFIG_HOME/agentic-sdlc-kit/config.yml`
   (default `~/.config/agentic-sdlc-kit/config.yml`). The file is strict: an
   unknown key or a relative path fails closed.
3. The repository's own `.ai-kit/`.

The same file may set `strictness: advisory | enforced | lockdown`, the strictness
`kit work route` reports (UEO-G1). It is the trusted setting: a repository's
`.ai-kit/project.yml` may only tighten it, and with no setting the route reports
`enforced`. See `docs/architecture/WORK_INTAKE_AND_ROUTING.md` §Strictness.

For the state root, a missing config file changes nothing. A relative `KIT_STATE_DIR`, or an invalid
config file, fails every state write closed; `kit doctor` reports it as `FAIL`.
`kit doctor` prints the resolved root and its source (`env`, `global-config` or
`default`). `kit doctor` also reports machinery that git would see (`hygiene`)
and suggests `kit attach global`. It only reports: it never edits `.gitignore`.
`kit state-root --json` prints `{ projectRoot, stateRoot, projectId,
source }` for hosts and the Mods pane to read instead of re-deriving the location. `project.yml`, specs and plans are not relocated (they are
project-rooted evidence). Mode 1 (`kit feature <id> run`) still requires committed
spec, plan and profile.

### `kit tdd-gate status`

`kit tdd-gate status [--host-strictness <advisory|enforced|lockdown>] [--json]` is a
read-only, host-facing status: it writes nothing anywhere and always prints exactly
one JSON object on stdout. `schemaVersion` is `1` and is a frozen contract (Mods
parse it). Success (exit 0):

```json
{
  "schemaVersion": 1,
  "projectRoot": "/abs/project",
  "strictness": { "mode": "enforced", "source": "default", "ignored": [] },
  "governedRunActive": false,
  "activeRuns": [],
  "unreadableRuns": []
}
```

The strictness comes from trusted Kit config (the user's global `config.yml`);
`--host-strictness` and `.ai-kit/project.yml` may only tighten it, and any ignored
loosening appears in `strictness.ignored`. `governedRunActive` is true when any
run (feature or fix) has a non-completed task or any run file is unreadable — the
governed-run predicate fails closed. Errors (invalid Kit config or profile, bad
`--host-strictness`, unknown subcommand) print
`{"schemaVersion":1,"error":{"message":"..."}}` on stdout and exit 1.

---

## One-time host setup (`kit host`)

Install the standing procedure once per host; per ticket you then type one line.

```bash
kit host list
kit host install claude-code      # ~/.claude/commands/kit-{feature,fix,resume}.md + user skill
kit host install all              # every host at its default scope (user where global, else project)
kit host install cursor --dir .   # .cursor/rules/sdlc.mdc + .cursor/mcp.json (project scope)
kit host install claude-code --scope project --dir .   # .claude/ commands + skill + .mcp.json (project scope)
```

`kit host install cursor`, `kit host install claude-code --scope project`, `kit host install agy`, and `kit host install gemini` also write the kit's MCP server into the host's MCP config (`.cursor/mcp.json`, `.mcp.json`, `~/.gemini/{antigravity-cli,config}/mcp_config.json`, or `.gemini/settings.json`), so the assistant can call the kit's tools. Claude Code's default scope is `user`, so its `.mcp.json` entry needs `--scope project`; `kit host install agy --scope project --dir .` installs the workspace skill into `.agents/skills/agentic-sdlc-kit/SKILL.md`. `kit host install opencode` writes the managed block to `~/.config/opencode/AGENTS.md` (user) or `AGENTS.md` (project), the three commands, the MCP entry in `~/.config/opencode/opencode.json` (user) or project `opencode.json`, and a one-line guard plugin (`.opencode/plugin/kit-guard.ts`, or `~/.config/opencode/plugin/` at user scope) that re-exports the kit's `sdlc-guard` OpenCode adapter from the kit install. The guard refuses governed tool calls, because an OpenCode plugin cannot ask, and logs each refusal to `.ai-kit/reports/host-denials.jsonl`. It also sets `KIT_HOST=opencode` in every shell the agent starts, so the agent needs no prefix and a human-only kit command refuses it, while a terminal you open outside OpenCode stays undeclared. The MCP entries hold this machine's absolute `kit` path and a `PATH` that reaches `rfe-mcp`, `node` and `rails-ai-context`, so project MCP files should stay out of version control unless every teammate has the same layout. Other servers in those files are kept. An edited `kit` entry is refused unless you pass `--force`.

Daily usage in Claude Code: `/kit-feature STORY-123 <ticket text and acceptance criteria>`.
Other hosts: `Implement STORY-123 per the kit protocol: <ticket>`.

Files you edited, or that the kit did not write, are never overwritten without `--force`.
Shared files (`AGENTS.md`, `GEMINI.md`, `CONVENTIONS.md`) only receive a replaceable managed
block. Blocking elicitation answers, `sdlc-guard` approvals and Mode 1's committed-artifact
requirement are unchanged: they stay with the human by design.

---

## Claude Code version baseline

| What                                         | Version | Where                                                                                           |
| -------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------- |
| Minimum for Mods                             | 2.1.287 | Mods docs; `plugins/*/.claude-plugin/plugin.json`                                               |
| Engine declarations verified against         | 2.1.329 | `plugins/*/.claude-plugin/types/claude-code/index.d.ts`, `packages/mod-sdk/src/types/events.ts` |
| CI validates with (`claude plugin validate`) | 2.1.319 | `.github/workflows/ci.yml` (`mods`, `live-agent` and `claude-code-conformance` jobs)            |

CI pins the newest release that is at least two weeks old. 2.1.329 was published
on 2026-11-19 and becomes eligible on 2026-12-03; until then CI validates on an
older release than the declarations were verified against. That gap is known and
intended, not an incompatibility. When bumping, change the three CI pins and the
table together.
