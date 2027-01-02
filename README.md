# Agentic SDLC Kit

A **runtime-independent** Agentic Software Development Lifecycle (SDLC) kit. It gives AI coding assistants and engineering teams a disciplined, structured workflow engine to take a feature, bug fix, refactoring, or new application from ambiguous requirements to verified, reviewable code without sacrificing software engineering rigor.

---

## Why this kit

AI coding assistants are good at writing code and unreliable at knowing when they are done. The kit
moves that decision out of the model:

- **Evidence-gated completion.** A feature or fix becomes `completed` only through `kit next --json`
  and a persisted Red → Green → Refactor chain. The agent cannot mark its own work done.
- **Tamper-evident record.** Every step lands in a hash-chained journal (`kit journal <id> --verify`).
- **Any host, one protocol.** Claude Code, Codex, Cursor, Antigravity (AGY), Gemini CLI, OpenCode
  and Aider drive the same loop. See [host status](docs/HOST_INTEGRATIONS.md#host-status-what-is-and-is-not-verified)
  for exactly what is verified on each.
- **Works on code you already have.** `kit inspect` and `kit start` read an existing repository
  and propose a profile; nothing is overwritten without `--force`.

How the claim is measured: [docs/benchmarks/premature-completion.md](docs/benchmarks/premature-completion.md).

## Quick Start (No Clone Required)

```bash
npm install -g @agentic-sdlc-kit/cli     # or: npx @agentic-sdlc-kit/cli start --host <your-assistant>
cd your-project
kit start --host claude-code             # codex | cursor | agy | gemini | opencode | aider | all
```

`kit start` writes `.ai-kit/project.yml` (detected stack and test, lint and build commands), then
installs the standing procedure into the host you named. A host is never guessed, because installing
writes into that tool's configuration. On a small Node project the whole run prints:

```text
Initialized Agentic SDLC Kit profile for 'orders-api':
  Profile:  node-typescript-sdk (kind=generic)
  Stack:    node-typescript
  Commands: test, lint, build
kit host install
  created   aider        ./CONVENTIONS.md
Next: open aider in this project and give it a ticket.
```

For AI review on pull requests, see [the ci-agent guide](docs/guides/11-ci-agent.md).

Then give your assistant a ticket. It drives `kit next --json` and stops only when the kit says so.

> **Name check:** this kit is `@agentic-sdlc-kit/cli`. The unscoped npm package `agentic-sdlc-kit` is a
> different project by another author. Always install with the scoped name.

### Other ways to install

```bash
# From a GitHub release (no npm registry needed; the CLI needs its two sibling packages).
# Set V to the release you want (https://github.com/shubhamtaywade82/agentic-sdlc-kit/releases):
V=1.21.0; R=https://github.com/shubhamtaywade82/agentic-sdlc-kit/releases/download/v$V
npm install -g $R/agentic-sdlc-kit-contracts-$V.tgz $R/agentic-sdlc-kit-core-$V.tgz $R/agentic-sdlc-kit-cli-$V.tgz

kit --version && kit doctor
```

### Coming from GitHub Spec Kit or OpenSpec

```bash
kit import spec-kit specs/012-password-reset/spec.md                  # -> docs/specifications/FEATURE-012/SPEC.md
kit import openspec openspec/changes/dark-mode --id FEATURE-021       # reads proposal.md and specs/**/spec.md
kit validate-spec docs/specifications/FEATURE-012
kit import tasks specs/012-password-reset/tasks.md --id FEATURE-012 --verify "pnpm test"   # -> docs/plans/FEATURE-012/plan.json
kit validate-plan docs/plans/FEATURE-012
```

**Tasks (`tasks.md`, either tool):** each unchecked `- [ ]` line becomes a plan task, file paths in
the text become its likely files, and a task waits for the one before it unless it is marked `[P]`.
Neither tool records how a task is verified, so every task gets the `--verify` command you pass, its
description as the criterion, scope `s` and risk `medium`. Ticked tasks are skipped. Tighten the
plan by hand before you start.

**Spec Kit:** user stories become scope and acceptance scenarios, `FR-` and `SC-` lines keep their
ids, and `[NEEDS CLARIFICATION]` markers become open questions. Spec Kit has no out-of-scope list, so
that field is marked "Not stated" for you to fill in.

**OpenSpec:** the proposal's Intent or Why becomes the overview, its scope lists become in and out of
scope, each added or modified requirement becomes a `REQ-` item, each scenario an `ACC-` item, and a
removed requirement is recorded as out of scope. The feature title comes from the proposal heading or,
for current proposals with none, from the change folder name. OpenSpec has no feature number, so
`--id` is required.

Only the spec is imported: `plan.md`, `tasks.md`, `design.md` and OpenSpec's archive are not.

### Step by step instead of `kit start`

```bash
kit inspect .                  # read-only: detected stacks, test frameworks, conventions
kit init .                     # write .ai-kit/project.yml
kit host install cursor        # or: claude-code, gemini, agy, codex, opencode, aider, all
```

### 3. Claude Code Marketplace (Optional)

Claude Code users can install runtime guard plugins directly from GitHub:

```bash
# Add the marketplace
claude plugin marketplace add shubhamtaywade82/agentic-sdlc-kit

# Install guard plugins
claude plugin install sdlc-guard@agentic-sdlc-kit
claude plugin install secret-guard@agentic-sdlc-kit
```

---

## Core Workflows

The kit provides 61 commands covering the complete SDLC:

### 0. Any engineering request (`kit work route`)

Not every task is a feature. `kit work route` classifies any request — explore, explain, research,
spike, POC, design, architecture review, feature, extending existing work, fix, debug, refactor,
cleanup, optimize, upgrade, migrate, tests, docs, review, CI, release, incident, chore — and prints
its route: how to verify it, the maturity its output aims at, its risk ceiling, the recipe steps,
the installed pack skills and Kit tools that apply, and what is unavailable (ADR-0052). It is
advice: it authorizes nothing and starts no run. Only `feature` and `fix` fit a governed run.

```bash
kit work route "Why is the reports page slow?"
kit work route "Continue the half-done export work" --json
kit work route "What is this?" --attach error.log
```

With the `session-brief` plugin, Claude Code gets the same route automatically for every prompt
(`kit work route --hook` on UserPromptSubmit), so nobody has to name a workflow or a skill.

For read-only work, `kit work readonly` supplies the evidence for its verification profile:

```bash
kit work readonly start                                   # record a fingerprint of the working tree
kit work readonly verify --explanation /path/to/answer.md
```

`verify` exits 0 only when no file changed since `start`, HEAD is unchanged, and every
`path:line` reference in the explanation is valid. Files Git ignores are not covered. Keep the
explanation outside the repository: a file added inside it counts as a change. The result is
evidence for an honest run; it does not defend against an agent that edits the record.

### 1. Repository Discovery & Initialization

```bash
# Inspect repository stacks, test frameworks, CI, and agent instructions (read-only)
kit inspect .

# Generate project profile (.ai-kit/project.yml)
kit init .
```

### 2. Requirements Elicitation (`kit elicit`)

```bash
# Ask the blocking questions for a feature, saving after each answer
kit elicit FEATURE-001
# Non-interactive (agents, CI): all-or-nothing
kit elicit FEATURE-001 --answers answers.json
# Gate check only: exit 1 while a blocking question has no user answer
kit elicit FEATURE-001 --check
```

Blocking questions must be answered by a person; only non-blocking ones may be recorded as assumptions.

### 3. Incremental Feature Workflow (`kit feature`)

Executes a strict vertical-slice engineering workflow with an **evidence-gated TDD loop** (ADR-0018):

1. **Spec**: Validates user stories and acceptance criteria.
2. **Plan**: Computes implementation DAG and verifies acyclicity.
3. **TDD**: Phase-driven Red $\to$ Green $\to$ Refactor per task. The agent writes tests and implementations between invocations; the kit runs verification, records evidence, and refuses to advance when a phase invariant is broken.
4. **Verify**: Audits the persisted evidence chain, then runs deterministic test/lint/typecheck verification.
5. **Report**: Generates an execution report with per-task TDD evidence.

The spec and plan are authored by your agent following
`docs/workflows/WORKFLOWS.md` (step 4: requirements-engineering, step 7:
implementation-planning). The loaders expect:

- `docs/specifications/features/<ID>/SPEC.md` starting with `# <ID>: Title`
  (missing or malformed title lines are rejected, not defaulted)
- `docs/plans/<ID>/plan.json` (or `PLAN.md` with an embedded JSON block)
  matching the Task/ImplementationPlan contracts in `docs/contracts/CONTRACTS.md`.
  The plan's `featureId` must match the requested feature id.

```bash
# Validate feature spec and implementation DAG
kit validate-spec docs/specifications/features/FEATURE-001/SPEC.md
kit validate-plan docs/plans/FEATURE-001/plan.json

# Drive the TDD phases (the agent implements between calls)
kit feature FEATURE-001 start
kit feature FEATURE-001 red TASK-001      # verification MUST fail
#   ... write the failing test, then implement TASK-001 ...
kit feature FEATURE-001 green TASK-001    # verification MUST pass
kit feature FEATURE-001 refactor TASK-001 # verification MUST pass again
kit feature FEATURE-001 verify            # audits evidence + final verification

# Preview the plan without executing anything:
kit feature FEATURE-001 verify --dry-run
```

Completion is blocked until every task has a persisted, complete
Red(failed) $\to$ Green(passed) $\to$ Refactor(passed) evidence chain.

**Acceptance-criteria lock (ADR-0033).** `kit feature <id> start`
hash-locks the plan's acceptance criteria into
`docs/plans/<id>/criteria-lock.json`. Every phase and the finalize gate
refuse a plan that drifted from the lock — a task or criterion cannot be
redefined mid-run while the run keeps collecting evidence against it.
Deliberate changes are a human decision:

```bash
kit accept-changes FEATURE-001 --preview  # show the criteria diff, write nothing
kit accept-changes FEATURE-001             # human-only re-lock (agents are refused)
```

Any host with terminal access (Cursor, AGY, CI) can drive the same
loop through the host-driven agent protocol (ADR-0021) — one bounded,
machine-readable entry point instead of prose instructions:

```bash
kit next --json        # { requiredAction, taskId, verificationCommand, nextInvocation, ... }
kit journal FEATURE-001 --verify   # tamper-evident executed record (hash-chained)
```

> **AI Assistant Shortcut:** In Claude Code, run `/kit-feature FEATURE-001 <story text>` to let the agent drive the complete specification, planning, and TDD loop automatically without typing individual CLI steps.

### 4. Disciplined Bug Fixing (`kit fix`)

A defect runs through the same evidence-gated engine as a feature (the issue id is the run id):

```bash
kit fix BUG-101 start
kit fix BUG-101 red TASK-001      # regression test must FAIL as an assertion
kit fix BUG-101 green TASK-001    # smallest correction must pass it
kit fix BUG-101 refactor TASK-001 # suite must stay green
kit fix BUG-101 verify            # audits the chain + whole-profile regression
```

Green is refused until Red was observed; the run is journaled like any feature run.

> **AI Assistant Shortcut:** In Claude Code, run `/kit-fix BUG-101 <expected vs actual>` to initiate the regression-first defect repair workflow.

### First-Class Code Review (`kit review`)

Drives deterministic-first, two-axis (`standards` vs `specification`), revision-pinned code review (`ADR-0032`):

```bash
kit review REV-001 start --base main
kit next REV-001 --json
kit review REV-001 collect --json
kit review REV-001 analyze --findings findings.json --standards "..." --spec-assessment "..."
kit review REV-001 resolve F-001 --waive --reason "Accepted behind VPN."
kit review REV-001 verify
```

See [`docs/guides/ruby-rails-code-review.md`](docs/guides/ruby-rails-code-review.md) for the Ruby/Rails scanner, gem, MCP, and constitution setup.

### 5. Scaffold Greenfield App (`kit new`)

Scaffolds an application repository with baseline ADRs, `.ai-kit/project.yml`, and initial specifications:

```bash
kit new my-app --stack node-typescript --dir ./apps
```

Supported stacks: `node-typescript`, `react-spa`, `rails-hotwire`, `python`, `go`.

### 6. Deterministic Verification (`kit verify`)

Executes configured test, lint, typecheck, and build steps in isolated process executions without arbitrary shell interpretation:

```bash
kit verify

# Opt-in container isolation: run every command inside the container
# declared in .ai-kit/execution.yml (fails closed; ADR-0034)
kit verify --isolated
```

The stop-hook quality gate (PORT-2) runs the same checks when the agent stops — through the Claude Code `stop-gate` plugin, failures feed back to the model as one message, identical failures are named stuck, and an unchanged tree is skipped:

```bash
kit stop-gate          # report mode: verdict + progress + capped feedback
kit stop-gate --stop-hook  # Claude Code Stop-hook JSON (used by the plugin)
```

The session-start brief (PORT-12) opens every session with what the kit already knows — active runs, next invocations, blocking questions, the last verification, and the stop-gate record — through the Claude Code `session-brief` plugin:

```bash
kit context --session   # the brief the SessionStart hook injects
```

The stop-hook quality gate (PORT-2) runs the same checks when the agent stops — through the Claude Code `stop-gate` plugin, failures feed back to the model as one message, identical failures are named stuck, and an unchanged tree is skipped:

```bash
kit stop-gate          # report mode: verdict + progress + capped feedback
kit stop-gate --stop-hook  # Claude Code Stop-hook JSON (used by the plugin)
```

Every `kit next` answer carries its budget (PORT-4): wall-clock elapsed against the profile's `budgets.runMinutes` ceiling (default 120) plus the current phase's attempt count — with economy-mode text at 70% of the ceiling ("smallest useful change") and final text at 90% ("one smallest change or stop"). Recovery hints carry gap memory (PORT-5): every rejected attempt gets a stable gap id — a hash over the phase, the failure classification, and the kit's own reason text (never raw output) — so the hint can say which failure modes the phase already produced ("never repeat what was already tried"), name a changed failure mode as progress, and withdraw feedback with an honest "stuck on the same gap" escalation instead of a bare attempt count when three identical failures prove the approach is circling.

The thresholds are fixed policy; only the ceiling is configurable:

```yaml
budgets:
  runMinutes: 90   # the run wall-clock ceiling kit next budgets against
```

The session-start brief (PORT-12) opens every session with what the kit already knows — active runs, next invocations, blocking questions, the last verification, and the stop-gate record — through the Claude Code `session-brief` plugin:

```bash
kit context --session   # the brief the SessionStart hook injects
```

### 7. Memory & Self-Evolution (CLSE)

Hierarchical memory store and Continuous Learning & Self-Evolution engine:

```bash
# Query episodic, semantic, and procedural engineering memory
kit memory "architecture invariants" --domain architecture

# Run continuous learning distillation, hypothesis generation & benchmarks
kit evolve
```

Protected lessons (ADR-0038): a correction observed during a run is
recorded as a *proposed* lesson — proposed lessons never influence
behavior. You or your agent activate the ones that hold. An agent's
activation is recorded under its host name, and Kit prints what new
sessions will be told and how to undo it:

```bash
kit lesson new --story FEATURE-001 --target rule --severity high \
  --title "Abuse limits for email endpoints" --body lesson.md
kit lesson recur L-20261212-001      # the same mistake happened again
kit lesson candidates                 # recurred often; a human decides
kit lesson activate L-20261212-001 --by Priya
kit lesson reject L-20261212-001 --by Priya --reason "too broad"   # also turns an active one off
kit lesson index                      # regenerate the review digest
```

Active lessons are injected into every new session's brief, severest
first; the file, the decision trail and the journal must agree, or the
lesson is treated as forged and ignored. Encoding a lesson into a real rule,
skill, or config (`kit lesson encode --ref <artifact>`, human-only) stops the
injection — the artifact carries it now.

Guarded self-tuning (ADR-0039): the kit scores its own TDD loops from
its journals and proposes changes — a human applies and keeps every one:

```bash
kit tune analyze                    # the scorecard: journal-derived metrics + findings
kit tune propose                    # findings -> proposals, capped (never auto-applied)
kit tune apply T-20261212-001 --by Priya --ref PR #101   # human-only (agents exit 3)
kit tune evaluate T-20261212-001    # baseline vs. after, with quality guardrails
kit tune keep T-20261212-001 --by Priya   # human-only; or revert, which an agent may do
```

Findings are deterministic rules over journal events (attempts per
task, first-pass rate, red rejections, review loops, blocked rate);
a proposal never changes behavior until a human applies it, and the
quality guardrails can veto an "improvement" that costs first-pass
success or review cycles.

Human-only commands are one registry (ADR-0040): accept-changes,
lesson encode, tune apply/keep, elicit --exempt,
bootstrap, mod-profile, config init, verdict-key rotate, approvals
add and red-exception are refused with exit 3 when the invocation is declared as an
agent host (--host/KIT_HOST) — the dispatcher enforces it before dispatch, and the sdlc-guard plugin asks the human
when an agent tries the same call through Bash.

Story kinds gate dynamically (ADR-0041): a plan declares storyKind
(feature|bugfix|change|refactor|chore); validate-plan enforces the
kind's evidence — a bugfix carries a root cause and an 8-file
footprint cap, a change lists the tests whose expectation it changes,
a refactor records the passing checks before the move. The criteria
lock freezes the kind at grooming, so the gates cannot be relaxed
mid-story.

The near-clone gate (ADR-0042) warns at validation when a task's text
names or collides with an existing symbol in the code-intelligence
index — reuse beats rewrite, but the same idea written differently is
legitimate, so these are warnings for the planner to look first, and
the gate skips honestly when no index answers.

Context packs brief each delegate (ADR-0043): module cards record a
module's purpose, its public API worth reusing and its gotchas, sealed
with the hash of the files they describe; `kit context --pack` renders
one task's criteria, likely files and cards, marking `[STALE]` the
moment a described file drifts — the pack never hides a stale card,
and never invents a missing one.

---

## AI Assistant Slash Commands & Host Workflows

While deterministic CLI commands (`kit inspect`, `kit verify`, `kit doctor`, etc.) run directly in terminal sessions and CI/CD pipelines, AI-driven workflows are initiated from inside your AI coding assistant (ADR-0013).

### Available Slash Commands (Claude Code)

After a one-time setup (`kit host install claude-code`), interact with your assistant using high-level slash commands:

| Slash Command      | Arguments                                        | Purpose & Workflow                                                                                                                                                                                        |
| :----------------- | :----------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`/kit-feature`** | `<TICKET-ID> <story text / acceptance criteria>` | Initiates and drives the vertical-slice feature workflow: guides specification and DAG task planning, validates schemas, and drives the Red $\to$ Green $\to$ Refactor TDD cycle per task until verified. |
| **`/kit-fix`**     | `<BUG-ID> <expected vs actual behavior>`         | Executes disciplined defect fixing: captures a failing regression test as an assertion first before applying the minimal fix and verifying behavior preservation.                                         |
| **`/kit-resume`**  | `<TICKET-ID>`                                    | Inspects the recorded run state and resumes an existing workflow from its current phase without restarting or discarding prior evidence.                                                                  |

_(Note: the informational CLI commands `kit refactor` and `kit optimize` print guidance for their workflows. Those workflows are not yet shipped as host slash commands.)_

### One-Time Host Setup (`kit host`)

`kit host` installs standing instructions, slash commands, and skills into each AI host's configuration surface, allowing agents to drive the kit's machine protocol (`kit next --json`) autonomously:

```bash
# List instruction surfaces across all supported hosts
kit host list

# Install slash commands and standing skill for Claude Code (~/.claude/commands/ & ~/.claude/skills/)
kit host install claude-code

# Install for all detected hosts at default scopes (user where global, else project)
kit host install all

# Install project-level rules for Cursor
kit host install cursor --dir .
```

### Agent tools over MCP (`kit mcp`)

Instead of shelling out, a host can call thirty-nine typed tools served over the Model Context Protocol on stdio. The server runs on the official TypeScript SDK v2 (`@modelcontextprotocol/server`).

Workflow tools:

- `kit_next`: the next protocol action for a feature run, with feedback on a rejected attempt when one applies.
- `kit_phase`: run one TDD phase (`red`, `green`, `refactor`) for a task. The kit runs the plan's own verification command. A call carrying a command is refused.
- `kit_status`: each task's phase and attempt count.
- `kit_review_status`: inspect the persisted state, scanner runs, and findings of a review run.
- `kit_review_collect`: run deterministic scanners, structural checks, and code-intelligence provenance collection for a review run.
- `kit_review_findings`: record independent standards/specification assessments and adjudicated findings for a review run.
- `kit_review_resolve`: mark an open review finding as fixed. Waiving is human-only: an agent's `waived` disposition is refused (`waiver.requires-human`).
- `kit_ecosystem_status`: read-only report of how the kit is linked to memory, the user MCP registry and the Claude mod (`ecosystem-status/1`). It takes no argument and starts no server.
- `kit_work_route`: classify any engineering request (explore, explain, spike, refactor, upgrade, incident, ...) and return its `WorkRoute`: work kinds with evidence, verification profile, maturity, risk ceiling, recipe, the skills and Kit tools that apply, and what is unavailable. Read-only advice; it authorizes nothing (ADR-0052).

Read-only context tools (`kit_rules_resolve`, `kit_rules_evaluate`, `kit_project_context`, `kit_rules_explain`, `kit_adr_search`, `kit_patterns_search`, `kit_verification_status`):

- `kit_rules_resolve`: the engineering rules that apply to given files, with the files each rule matched.
- `kit_rules_evaluate`: evaluate the project constitution (ADR-0023) over given files or the whole repository.
- `kit_project_context`: task-scoped rules, constitution gate, patterns, decision titles and the last verification.
- `kit_rules_explain`: one engineering rule, its scope and its history.
- `kit_adr_search`: architecture decision records matching a query.
- `kit_patterns_search`: project design patterns matching a query.
- `kit_verification_status`: the most recent recorded `kit verify` report, or `null`.

Learning tool:

- `kit_learning_record`: record one privacy-safe learning event. Free text is refused by the schema.

Workflow facade:

- `kit_workflow`: high-level start/advance/status/finalize over the deterministic core workflow.

Human approval tools (in-session dual-era MCP elicitation with `once`/`session`/`always` standing grants, which only you can give; `.ai-kit/project.yml` cannot approve for you):

- `kit_elicit`: ask the user the clarification questions for a feature, one at a time, with options where a question has them. Each answer is saved as it is given, and the optional questions share one last form. The agent fills in who uses the feature, what done means and how to roll back from the ticket (`drafts`), and you see what it wrote.
  - For a new feature, `kit next` first returns `agent.clarification-proposal`: the agent reads the ticket, SPEC, plan and repo, then proposes questions (each with rationale + evidence refs) via `kit elicit <ID> --questions <file>`, or records an attestation (questions: [] + non-empty basis) when there is no open ambiguity. No question without evidence is accepted.
  - The agent may never answer its own blocking question (exit 3). Only proposed blocking questions are asked.
- `kit_elicit_exempt`: exempt a feature from clarification.
- `kit_accept_changes`: accept criteria changes for a feature.
- `kit_approve_red_exception`: approve a Red exception for a task. Without a form, you type `!kit red-exception <feature> <task> --by '<your name>' --reason '<your reason>'`. An agent cannot run that line, not even with your approval in the host, because it would be writing your reason (ADR-0060 Amendment 7).
- `kit_review_waive`: waive a review finding.
- `kit_lesson_decide`: activate, encode, or reject a lesson. Only encoding asks you; activating returns a notice for you.
- `kit_tune_decide`: apply, reject, keep, or revert a tuning proposal. Only applying and keeping ask you.
- `kit_admin_action`: run high-impact admin actions (`verdict-key-rotate`, `bootstrap`, `config-init`, `mod-profile`). The first two need a typed phrase; the others take one pick.
- `kit_approvals_add`: add a standing approval (`kit approvals add`). You type `ALLOW <pattern>` and choose this repository (the default) or every repository. A standing or session approval never answers this form.
- `kit_submit_approval`: OpenCode, Cursor and Antigravity, where they show no form. The assistant brings back the answer you gave in chat to one question, bound to its `requestId` and `actionDigest`. On every other host it refuses, and `approvals.allowAgentRelayed` in `.ai-kit/project.yml` does not switch it on.

When the host cannot show a form, the tool approves nothing and returns a `route`: one line the user types at the same session's prompt, such as `!kit elicit FEATURE-001 --answer 'users=Merchants'`. Claude Code shows the forms. OpenCode 1.19 and the Cursor CLI do not.

In OpenCode, Cursor and Antigravity the assistant asks you with its own question tool instead and passes your answer on. Kit cannot check that you said it, so it records the answer as relayed (`relayedBy`, or `relayed by <client>` on a lesson). Cursor is matched by the name `cursor-vscode`; a Cursor CLI that gives another name keeps the typed line. This covers the clarification questions, `lesson encode`, `tune apply` and `tune keep`, each for that one time. `accept-changes`, a Red exception, a review waiver, `elicit --exempt`, `mod-profile`, `config init`, `bootstrap`, `verdict-key rotate` and `approvals add` still need the line you type (ADR-0060 Amendments 6 and 8).

A clarification question takes one option, or several where it is marked `multiSelect`. Where the assistant recommends an answer you can pick "Continue with the recommendation", or stop being asked for the rest of the feature or the session. Questions about auth, production, the schema or data are asked all the same (a proposed one needs its `riskTags`). Nothing is taken for you after a timeout.

Your `always` approvals are kept in `.config/agentic-sdlc-kit/approvals.json` in your account's home directory. `XDG_CONFIG_HOME` does not move that file, because a project can set it. `kit approvals list` says so if you have approvals elsewhere.

The kit also consumes external MCP servers under its own policy, which is separate from this server. See [`docs/MCP_INTEGRATION.md`](docs/MCP_INTEGRATION.md) and `kit mcp servers`.


Register the server with an MCP-capable host, for example in a project's `.mcp.json`:

```json
{
  "mcpServers": {
    "agentic-sdlc-kit": { "command": "kit", "args": ["mcp"] }
  }
}
```

Supported host surfaces include:

- **Claude Code**: Slash commands (`/kit-feature`, `/kit-fix`, `/kit-resume`) and standing skill in `~/.claude/` (plus project `.mcp.json` via `--scope project`)
- **Cursor / Cursor CLI**: Always-on SDLC rules in `.cursor/rules/sdlc.mdc` and `.cursor/mcp.json`
- **Antigravity (AGY)**: Standing skill in `~/.gemini/skills/agentic-sdlc-kit/SKILL.md` (or `.agents/skills/` at project scope) and MCP config in `~/.gemini/{antigravity-cli,config}/mcp_config.json`
- **Gemini CLI**: Managed instruction block in `~/.gemini/GEMINI.md` or `GEMINI.md` and `mcpServers.kit` in `.gemini/settings.json`
- **Codex**: Managed instruction block in `.codex/AGENTS.md` or `AGENTS.md` (with `~/.codex/config.toml` `[mcp_servers.kit]` snippet)
- **OpenCode**: Managed instruction block in `~/.config/opencode/AGENTS.md` or `AGENTS.md`
- **Aider**: Managed convention block in `CONVENTIONS.md`

See [`docs/HOST_INTEGRATIONS.md`](docs/HOST_INTEGRATIONS.md) for full configuration details and host-driven protocol documentation.

---

Code intelligence (`kit_code_*`), answered by the project's code-intelligence provider. A project that selects no provider gets `disabled`; a provider that cannot answer gets `unavailable`, and fails the call when the profile sets `failOpen: false`:

- `kit_code_health`: whether the provider can reach its analysis backend, with its version.
- `kit_code_search`: symbols matching a feature query, each with the reason it matched (`label`, `file` or `entrypoint`).
- `kit_code_graph`: a bounded feature-flow graph slice, with confidence and evidence on every edge.
- `kit_code_symbol`: one symbol with its incoming and outgoing relationships.
- `kit_code_source`: a bounded source range; secret files and paths outside the repository are refused.
- `kit_code_path`: the shortest relationship path between two symbols; an empty path means none exists.
- `kit_code_impact`: direct and transitive callers, data dependents and related tests for one symbol.
- `kit_code_changed_impact`: the blast radius of the files you pass; the kit never reads the working tree.
- `kit_code_explain`: why two symbols are connected, with the edge's confidence and evidence.
- `kit_code_context`: a bounded architecture pack for a feature, for planning a change.

External gateway: `kit_external_list` shows the external MCP servers available to the project, with their tools and whether each needs approval; it shows names only. `kit_external_call` runs one granted tool through the broker, which enforces the grant, the approval and the execution record. Capabilities reserved for the kit's lifecycle, such as index refresh, are refused.

### Project packs (digest-pinned)

`kit packs install <dir>` copies a local pack directory to `.ai-kit/packs/<id>/` and pins its SHA-256 tree digest in `.ai-kit/packs.lock.json`. The install is refused unless the merged shipped-plus-installed pack set still loads with no new refusal. `kit packs list` re-digests every pin and exits non-zero on any drift. `kit packs remove <id>` drops the pin and the copy. A pack whose bytes no longer match its pin loads nothing, and the loader reports why.

The pin proves the installed bytes match what was approved. It does not prove who wrote the lock: an agent with write access to `.ai-kit/` can rewrite both. Control-plane isolation is deferred (see `docs/roadmap/ECOSYSTEM-BACKLOG.md`).

## Claude Code Runtime Plugins (Mods)

The kit includes 4 installable plugins in [`plugins/`](plugins/):

| Plugin             | Capability                 | Function                                                                                                                                                                                                |
| :----------------- | :------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`sdlc-guard`**   | `tool.call`, `tool.check`  | Token-level classifier: asks before destructive commands (`rm -r`, force-push, `reset --hard`, DB drops, deploys, `curl \| sh`) via `$.ui.ask`; denies when non-interactive; fails closed via `.catch`. |
| **`secret-guard`** | `tool.call`                | Redacts secrets in tool output, refuses secret-bearing writes/commits, and scans local commit history before a narrow push; ambiguous push scopes are denied.                                           |
| **`model-router`** | `turn.step`, `agent.spawn` | Routes model and effort per request and per subagent; suggest-only by default, preserves explicit model choices.                                                                                        |
| **`run-observer`** | Lifecycle events           | Records telemetry with per-run event caps and a bounded retained-run window. Telemetry and state-publication failures never block the chain.                                                            |

Install plugins into your runtime environment. Each plugin is a Claude Code
Mod (v2.1.287 or later): it ships its hooks as TypeScript source
(`hooks/register.ts`) that Claude Code loads in-process, so linking works
straight from a fresh clone with no build step. The installer validates each
hooks module path before linking and reports per-plugin results:

```bash
kit install --profile full-sdlc --stack node-typescript
```

---

## Agentic Mods Marketplace (scaffold)

This repository also hosts the **agentic-mods** marketplace layer: the Claude Code distribution and UX surface built on top of the kit's engineering core. The scaffold (merged from the standalone `agentic-mods` design, see the integration plan below) adds:

- **`mods/`** — 8 engineering workflow mods: `sdlc-controller`, `evidence-gate`, `change-contract`, `tdd-conductor`, `regression-orchestrator`, `pr-readiness`, `architecture-guard`, `release-conductor`. Each ships an `agenticMods` capability manifest in `.claude-plugin/plugin.json` (hooks, network/process access, `claudeCode >= 2.1.287`).
- **Marketplace packages** — `@agentic-mods/sdlc-bridge` (the only package allowed to coordinate `@agentic-sdlc-kit/core`), `workflow-ui`, `preset-resolver`, `external-mod-adapters`; and `@agentic-sdlc-kit/cockpit`, the optional terminal UI for `kit cockpit` (install it next to the CLI; it releases with the kit).
- **`workflows/`** — declarative stage machines for feature-development, tdd, bug-fix, regression, review, refactoring and release, with per-stage mod bindings.
- **`marketplace/presets/`** — installable bundles: `essential`, `engineering`, `tdd`, `release`, `regulated`.
- **`tooling/`** — `pnpm marketplace:generate` / `pnpm marketplace:validate` maintain [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json), which now registers the 8 mods alongside the 4 runtime guard plugins.

Status: **scaffold**. The mods compile and are registered in the marketplace manifest; runtime wiring is the next milestone — `defineMod` still comes from a local stand-in until `@agentic-sdlc-kit/mod-sdk` exports it, and `sdlc-bridge` maps its request/decision types onto the real core APIs. See [`docs/product/AGENTIC_MODS_INTEGRATION_PLAN.md`](docs/product/AGENTIC_MODS_INTEGRATION_PLAN.md) for the phased roadmap, [`docs/architecture/AGENTIC_MODS_MARKETPLACE.md`](docs/architecture/AGENTIC_MODS_MARKETPLACE.md) for the marketplace layering rules, and [`docs/mods/MOD_DEVELOPMENT.md`](docs/mods/MOD_DEVELOPMENT.md) for the authoring workflow.

---

## Skills Packs Integration

The kit integrates four external agent-skills packs: three stack-scoped
expertise sources for AI coding agents, plus one cross-cutting persona pack.
Each pack follows the open Agent Skills format; the kit never bundles pack
content — `kit skills` fetches packs from their GitHub repositories at
install time and maps the kit's SDLC workflow stages (requirements, spec,
plan, tdd, verify, review, fix, refactor, release) to concrete skills per
stack:

| Pack                          | Repository                                                                                              | Skills | Kit stacks served    |
| :---------------------------- | :------------------------------------------------------------------------------------------------------ | -----: | :------------------- |
| **`ruby-agent-skills`**       | [shubhamtaywade82/agentic-rails-pack](https://github.com/shubhamtaywade82/agentic-rails-pack)             |    104 | `ruby-rails`, `ruby` |
| **`node-agent-skills`**       | [shubhamtaywade82/node-agent-skills](https://github.com/shubhamtaywade82/node-agent-skills)             |    322 | `node-typescript`    |
| **`react-agent-skills`**      | [shubhamtaywade82/react-agent-skills](https://github.com/shubhamtaywade82/react-agent-skills)           |    129 | `react-typescript`   |
| **`operator-persona-skills`** | [shubhamtaywade82/operator-persona-skills](https://github.com/shubhamtaywade82/operator-persona-skills) |      2 | all (cross-cutting)  |

`operator-persona-skills` adds two advisory working personas — an
execution-first operator and an evidence-driven stoic scientist — that apply
to every stack and stage. Persona recommendations ride along the stage
expertise (`fix` and `verify` work in the scientist persona; the rest in the
operator persona) and never gate or alter deterministic SDLC phases,
verification outcomes, or approvals.

```bash
kit skills                                          # list the integrated packs
kit skills recommend --stack ruby-rails --stage tdd # which expertise to load per SDLC stage
kit skills install node-agent-skills --dir ./my-app # install into .claude/skills (idempotent)
kit skills install operator-persona-skills --dir ./my-app # personas install the same way
```

Installed skills land in `<project>/.claude/skills/<skill>/` and are recorded
in `<project>/.ai-kit/skills-manifest.json` with the pack commit. See
[`docs/skills/SKILL_PACKS.md`](docs/skills/SKILL_PACKS.md) for the full
workflow mapping, install options, and the core registry API.

---

## Monorepo Architecture & Contributing (For Contributors)

For developers contributing to or testing the kit directly from source:

### Requirements & Setup

- **Node.js**: `>= 22` (root `engines` floor — ADR-0031 §10; CI matrix runs Node 22 and 24)
- **pnpm**: `>= 12.0.0` (pinned via `packageManager` in `package.json`)

```bash
# Clone the repository
git clone https://github.com/shubhamtaywade82/agentic-sdlc-kit.git
cd agentic-sdlc-kit

# Install dependencies
pnpm install --frozen-lockfile

# Build all packages and plugins
pnpm run build

# Run full verification (architecture check, build, lint, typecheck, test)
pnpm run verify
```

### Monorepo Structure

```
agentic-sdlc-kit/
├── packages/
│   ├── contracts/            # Shared Zod schemas and TypeScript domain contracts (imports nothing)
│   ├── core/                 # Runtime-independent workflow engine, DAG planner, TDD machine, CLSE
│   ├── cli/                  # `kit` command-line interface (61 commands)
│   ├── claude-code-adapter/  # Host runtime adapter and approval gate boundary
│   ├── mod-sdk/              # Mod development framework (MockRuntime, capabilities, middleware)
│   ├── testing/              # Test fixtures, assertion helpers, and contract validators
│   ├── sdlc-bridge/          # ONLY package that coordinates core from the marketplace layer (scaffold)
│   ├── workflow-ui/          # Workflow / TDD / readiness panel state (scaffold)
│   ├── cockpit/              # Unified engineering cockpit state (scaffold)
│   ├── preset-resolver/      # Preset → mod set resolution (scaffold)
│   └── external-mod-adapters/ # Adapters for catalogued external mods (scaffold)
├── plugins/                  # Standalone Claude Code runtime plugins (Mods)
│   ├── sdlc-guard/           # Intercepts destructive operations and enforces fail-closed policy
│   ├── secret-guard/         # Scans and redacts credentials and API keys before write/exec
│   ├── model-router/         # Cost-aware model tier routing (Haiku / Sonnet / Opus)
│   └── run-observer/         # Bounded event streaming and telemetry recorder
├── mods/                     # agentic-mods marketplace engineering mods (8, scaffold)
├── workflows/                # Declarative SDLC workflow stage machines (scaffold)
├── marketplace/              # Installable mod presets (scaffold)
├── tooling/                  # Marketplace generation/validation + create-mod (scaffold)
├── docs/                     # Specifications, architecture, contracts, ADRs, and workflows
└── scripts/                  # Architecture verification and build scripts
```

### Architectural Invariants

Enforced by `scripts/check-architecture.ts` in CI:

1. `contracts` imports nothing from sibling packages.
2. `core` imports only from `contracts`.
3. `cli` imports only from `core` and `contracts`, plus `cockpit` as an optional lazy import.
4. `testing` imports only from `contracts`.
5. `claude-code-adapter` imports only from `contracts`.
6. `mod-sdk` imports only from `contracts` and `core`.
7. `plugins/*` import only from `contracts`, `core`, and `mod-sdk`.
8. The engine core is **runtime-independent**; host adapters bridge host-specific runtimes to core contracts.

---

## Documentation

- **[Documentation site](https://shubhamtaywade82.github.io/agentic-sdlc-kit/)** — Complete rendered documentation (guide, workflows, architecture, contracts, ADRs) deployed to GitHub Pages.
- [`QUICKSTART.md`](QUICKSTART.md) — Step-by-step practical walk-through.
- [`docs/guides/12-upgrade-and-troubleshoot.md`](docs/guides/12-upgrade-and-troubleshoot.md) — Compatibility checks, diagnosis, rollback, token/configuration errors, and the package upgrade path.
- [`docs/HOST_INTEGRATIONS.md`](docs/HOST_INTEGRATIONS.md) — Setup and usage guide for Claude Code, Cursor, AGY, and CI/CD.
- [`docs/skills/SKILL_PACKS.md`](docs/skills/SKILL_PACKS.md) — Integrating the ruby/node/react agent-skills packs with kit stacks and workflows.
- [`AGENTS.md`](AGENTS.md) — Coding conventions and architectural invariants for AI agents.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — Contribution standards and verification requirements.
- [`docs/product/AGENTIC_MODS_INTEGRATION_PLAN.md`](docs/product/AGENTIC_MODS_INTEGRATION_PLAN.md) — agentic-mods marketplace scaffold: product boundary, bridge design, presets, and phased roadmap.
- [`docs/architecture/AGENTIC_MODS_MARKETPLACE.md`](docs/architecture/AGENTIC_MODS_MARKETPLACE.md) — Marketplace layering rules for mods, cockpit, and the sdlc-bridge.
- [`docs/mods/MOD_DEVELOPMENT.md`](docs/mods/MOD_DEVELOPMENT.md) — How to author, declare, and register a new mod.
- [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md) — Monorepo design, boundaries, and invariants.
- [`docs/workflows/WORKFLOWS.md`](docs/workflows/WORKFLOWS.md) — State machine specifications for feature, app, fix, and refactor.
- [`docs/product/PRODUCT.md`](docs/product/PRODUCT.md) — Vision, target personas, and non-goals.
- [`docs/security/SECURITY.md`](docs/security/SECURITY.md) — Threat model, security boundaries, and redaction rules.
- [`docs/adr/`](docs/adr/) — Architecture Decision Records (ADR-0001 through ADR-0031, plus the ADR-ECO ecosystem series).

---

## Safety & Boundaries

Claude Code Mods and host-runtime plugins execute with the host process's system permissions. They are **not** an operating-system sandbox. Real system isolation requires OS user permissions, containerization, credentials scoping, and deployment gates. See [`docs/security/SECURITY.md`](docs/security/SECURITY.md).

---

## Name and related projects

This repository is the **Agentic SDLC Kit** (`@agentic-sdlc-kit/cli`): a runtime-independent, evidence-gated software development lifecycle engine with a tamper-evident journal and host-neutral protocol.

It is distinct from the GitHub-native governance tool `sdlc` (SobSoft) and from the lightweight Agent Skills pipeline (zeeshanhanif/agentic-sdlc-kit). Those projects are complementary: SobSoft is stronger on human/organizational approval gates; the skills pipeline is stronger on lightweight, portable process definition. This kit is strongest on technical completion evidence and auditability.

See [`docs/architecture/ECOSYSTEM_INTEGRATION_SPEC.md`](docs/architecture/ECOSYSTEM_INTEGRATION_SPEC.md) for the ecosystem boundary and ownership matrix.

---

## License

MIT. See [`LICENSE`](LICENSE).
