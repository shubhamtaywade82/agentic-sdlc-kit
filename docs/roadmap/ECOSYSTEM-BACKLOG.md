# Ecosystem backlog

Status ledger for the ecosystem programme: what shipped in the linking slice, what the pasted reviews claimed and what the code showed, what is deferred with its precondition, and what remains unverified. Every item the programme received is listed here with an ID, an owner repo and a status. Nothing is dropped silently.

Status values:

- **DONE**: committed on `nemesis/determined-franklin-bfp91e` in the named repo, with a test.
- **DONE-VERIFIED**: DONE, and checked end to end with a command whose result is recorded.
- **DEFERRED**: not built. The precondition is named.
- **STALE**: a pasted claim that the code shows to be false or already fixed.
- **UNVERIFIED**: a claim or external format that could not be confirmed from a source. It is not built on.

## 1. Shipped in the linking slice (kit repo)

| Item | Commit | Status | Evidence |
|---|---|---|---|
| `kit ecosystem status [--json]` and the `ecosystem-status/1` contract | `d44ae3e` | DONE | `packages/contracts/src/ecosystem/status.ts`; `packages/cli/src/commands/ecosystem.ts` |
| Review P0-A: content fingerprint bound at collect, checked at finalize | `24dad60` | DONE | `packages/core/src/workflows/review/content-fingerprint.ts` and its real-git tests |
| Review P0-B: required scanners block finalization | `24dad60` | DONE | `scanner-runner.test.ts` ("stamps required on every run"); `review-workflow.test.ts` |
| Review P0-C: waivers are human-only | `24dad60` | DONE | `review-workflow.ts` refuses `waiver.requires-human` for non-human or missing actors |
| Review P0-D: feature gate needs a fresh passed review | `24dad60` | DONE | `review-next-action.ts` (`reviewGateStatus`) |
| Security note on waivers and the declared-actor limit | `0edd6c3` | DONE | `docs/security/SECURITY.md` section 4.2 |
| Clarification gate: `human.clarification` | `c68f683` | DONE | `packages/core/src/elicitation/clarification.ts`; `elicit.test.ts` (agent answers refused, exit 3) |
| `/kit-feature`, `/kit-fix`, `/kit-resume` for OpenCode; OpenCode MCP target | `fdf338b` | DONE | `kit host install opencode` into a temp dir wrote the instruction block, three command files and `opencode.json` with `mcp.servers.kit`. The external format (command directory, `mcp` key, `environment` key) is UNVERIFIED, see B-10 |
| Review fix verification: `fixed-pending-verify` bound to the reviewed fingerprint; a re-detected condition reopens (matched by rule and path, not positional id); analysis input cannot set or clear dispositions | `8629705` | DONE | `packages/core` review suites 27/27, including `review-integrity.test.ts` (red first); CLI `review-rails-fixture` rewritten to the re-collect flow |
| Ledger: review-fix status and unverified host formats recorded | `72a99fb` | DONE | `docs/roadmap/ECOSYSTEM-BACKLOG.md`; OpenCode row downgraded to DONE, external format UNVERIFIED (B-10) |
| Control-plane write rule: `Edit`, `Write` and `NotebookEdit` into `.ai-kit/**`, into `criteria-lock.json`, and into a plan or spec once its criteria are locked are governed by sdlc-guard. Interactive: ask. Headless: deny. Pre-lock plan and spec writes are allowed. Fail closed when the lock probe errors or the path is unresolvable | `ed426b6` | DONE | `plugins/sdlc-guard/policies/write-guard.ts`; `tests/write-guard.test.ts` (12) and `tests/control-plane-register.test.ts` (10); sdlc-guard 125/125; `pnpm run verify` exit 0. **Not covered:** `Bash` writes (`sed -i`, `tee`, redirection), symlinks, other hosts. See B-01 |
| Control-plane rule for Bash: a write that names `.ai-kit` or `criteria-lock`, a write through an unresolved `$VAR`, `$(...)` or glob, a `cd` into an unresolved path, and a plan or spec write once its feature is locked are governed by sdlc-guard. Reads are never governed. Interactive: ask. Headless: deny. Fail closed | `d040378` | DONE | `plugins/sdlc-guard/policies/bash-control-plane.ts`; `tests/bash-control-plane.test.ts` (scanner, 57 cases incl. the red-first glob and `cd` cases) and `tests/control-plane-bash-register.test.ts` (through the hook); sdlc-guard 191/191; `pnpm run verify` exit 0. **Not covered:** a program that builds its own path at run time (`python -c`, `node -e`, `git apply`), symlinks, and a glob that reaches `docs/` without naming it. See B-01 |
| Control pins (B-01 b): at start the plan directory, the spec directory and `.ai-kit/project.yml` are digested into the journal (`control.pinned`) before `workflow.started`. Every TDD, strength and finalize gate recomputes them and refuses on drift. A change is accepted only by `kit accept-changes`, a human-only command, journaled as `control.accepted`. A started run with no pin refuses. An unreadable journal refuses, never "not started". Criteria and pins move in one acceptance | `217c66f` | DONE | `packages/core/src/planning/control-digests.ts`, `control-pins.ts`, `feature-acceptance.ts`; `control-pins.test.ts` (21), `feature-acceptance.test.ts` (8), feature-workflow mid-run tests (verification-command swap refused, profile edit refused, agent refused); CLI accept-changes incl. spec-only drift; tier-c golden trace updated; core 1598 passed; `pnpm run verify` exit 0. **Not covered:** the digests are unkeyed, so a rewrite of the journal and its anchor together re-pins (the ADR-0033 limit); tamper tests are B-01 (c). See B-01 |
| Adversarial tamper tests for the control pins and the guard (B-01 c). Core: a journal edited in place, cut, reordered, emptied or deleted refuses; a second `control.pinned` and an agent `control.accepted` refuse; an artifact swapped for a symlink, or extended with a file the loader prefers, refuses; a forged copy under a relocated state root refuses. The trusted read verifies the chain and the tail anchor before any pin is believed. Guard: `KIT_STATE_DIR` and `XDG_CONFIG_HOME` assignments in Bash are governed; a write to the global `agentic-sdlc-kit/config.yml` is governed for Edit, Write and Bash; `npx`, `pnpm`, `yarn`, `node` and similar runners that reach a human-only `kit` subcommand are governed | core `4e5bfb3`; guard in the commit that adds this row | DONE | `packages/core/src/planning/control-pins.tamper.test.ts` and `control-artifacts.tamper.test.ts`; `plugins/sdlc-guard/tests/control-plane-tamper.test.ts` and `control-plane-tamper-hook.test.ts`; core 1616 passed, 1 expected-fail; sdlc-guard 241 passed, 4 expected-fail; `pnpm run verify` exit 0. **Residuals, each an `it.fails` that turns red when closed:** a runtime-built `.ai-kit` path in `node -e` or `python -c`; a relocation sourced from a file (`source env.sh`); a `KIT_STATE_DIR` key written into `.claude/settings.json`; the criteria gate alone does not refuse a re-locked lock whose journal hash was edited to match (ADR-0033 defence in depth holds through the pin gate). **Design limit, not testable here:** the digests are unkeyed, so a rewrite of the journal and its anchor together re-pins |
| `kit_ecosystem_status` agent tool (read-only, refuses arguments) | `2656106` | DONE | `packages/cli/src/application/agent-tools/ecosystem-tools.ts`; dispatch and MCP tests |
| Digest-pinned project pack registry: `kit packs install`, `remove` and `list` | `170d341` | DONE-VERIFIED | see section 1a; built CLI run in a scratch project (install, clean list exit 0, tampered list exit 1, refused reinstall, remove) |
| ADR-0013 naming (`/kit:` to `/kit-`) with dated amendment | `fdf338b` | DONE | `docs/adr/ADR-0013-cli-vs-slash-commands-distinct.md` (amendment in `fdf338b`) |

### 1a. Project pack registry (what it does and does not prove)

- `kit packs install <dir>` copies a local pack directory to `.ai-kit/packs/<id>/` and pins its SHA-256 tree digest in `.ai-kit/packs.lock.json`.
- The install is refused unless the merged shipped-plus-installed pack set adds no new refusal. A shipped pack that the candidate would knock out is caught.
- `kit packs list` re-digests every pin and exits 1 on any `modified` or `missing` pack, or any diagnostic.
- The loader (`loadPacks`) admits an installed pack only when its bytes match its pin. A corrupt lock loads nothing (fail closed).
- **Does not prove authorship.** An agent with write access to `.ai-kit/` can rewrite the pack and the lock together. Closing that gap is control-plane isolation (section 3, B-01).
- **Does not vet the source.** Installation takes a local path. There is no remote index, so trust in the source is the operator's decision at install time.
- **No catalog entry for `agentic-rails-pack`.** `catalog-extras.json` launches PATH binaries. The pack's MCP server is `bin/mcp-server`, a repo-relative Ruby script with no installed executable, so any entry would carry a placeholder path. Deferred to CL-01 in `agentic-rails-pack` (publish a launchable command first).

## 2. Verified and stale claims from the pasted reviews

Checked against the code at the start of this slice. "Real" means the code shows the problem; "stale" means the code already handles it.

| Pasted claim | Result | Where checked |
|---|---|---|
| Verification rollup reports `passed` for a passed+skipped mix | STALE (fixed) | `packages/contracts/src/verification/report.ts:76` blocks on a required skipped check |
| Gateway cancel race | STALE (fixed) | `gateway.ts:279` aborts synchronously first |
| Journal redaction is shallow | STALE (fixed) | `journal.ts:159` `redactValue` recurses; journal writes are locked (`writeLockedEvent`) |
| Review is only `kit improve` | STALE | `packages/core/src/workflows/review/*` exists (ADR-0032) |
| Feature gate accepts any older passed review | REAL, fixed in `24dad60` | `review-next-action.ts` |
| An agent can waive a finding | REAL, fixed in `24dad60` | `review-workflow.ts` |
| A review pins only `HEAD` | REAL, partly fixed in `24dad60` | Fingerprint binds working-tree and untracked content; `verify` still requires HEAD == pinned revision (REVISION_MISMATCH). This split is deliberate. |
| A failed required scanner does not block finalization | REAL, fixed in `24dad60` | `review-workflow.ts` `blockingScannerRuns` |
| `/kit-feature` is Claude-only | REAL, fixed in `fdf338b` for OpenCode; Cursor still rules-only (section 4) | `targets.ts` |
| ADR-0013 uses `/kit:feature` | REAL, fixed in this commit | ADR amendment |
| Rails pack lacks review skills | STALE | `ai-code-review`, `change-review`, `stack-minimality-review`, `ruby-clean-code` exist |
| Blocking questions always `[]` | REAL, fixed in `c68f683` | `next-action.ts` emits `human.clarification` |
| RFE `engines` and `rfe_health` | VERIFIED | `rails-flow-explorer` `package.json` engines `node >=24.0.0`; `rfe_health` exists |
| Rails pack skill count 104 | STALE; the pack has 107 skills | `skill-manifest.yml` |
| ruby-agent-skills has 107 skills | VERIFIED | |
| ci-agent CIA-001 issue-fix llm-consult preflight | VERIFIED as present | `issue-fix.ts:193` |
| CIA-003 | STALE for most of its claims (task #6 check) | ci-agent | — |
| `artifact-review` mode exists | VERIFIED | `packages/cli/src/run.ts:257` in ci-agent (the mode is a run mode, not a new service) |
| agent-memory-kit CLI has `install` and `integrations` | VERIFIED | |
| MEMORY_SCOPE claim | UNVERIFIED | No source located |
| mods `kit-bridge` exists; no `ecosystem-status` or `human.clarification` strings yet | VERIFIED at start of slice; parsers are deferred to M-01 | |
| ollama-sdk is a real SDK, unchanged | VERIFIED | |

## 3. Deferred (not built in this slice)

Each item names its owner repo and its precondition. Items marked "first" are the next slice.

| ID | Item | Owner | Precondition |
|---|---|---|---|
| B-01 | Control-plane isolation. **Done, with residuals:** the `Edit`/`Write`/`NotebookEdit` rule (`ed426b6`), the `Bash` rule (`d040378`), the control pins (`217c66f`), and the adversarial tamper tests (c) (core `4e5bfb3`, guard in the commit that adds the (c) row). The residuals are `it.fails` cases listed in that row and stay open until closed. Journal anchoring is B-05 and is not part of B-01 | kit | **First.** Highest risk: the pin and the waiver rules are only as strong as this. |
| B-02 | `StoreReadResult`: distinguish corrupt from missing store reads | kit | B-01 |
| B-03 | Per-feature execution lease | kit | — |
| B-04 | Dirty-worktree preflight in `workspace.ts` | kit | — |
| B-05 | Journal anchoring | kit | B-01 |
| B-06 | Profile-level `elicitation.required` flag | kit | — |
| B-07 | Flag-aware sdlc-guard classification of `kit review --waive` as human-only (today the guard does not see the flag; the core check is the enforcement) | kit | — |
| B-08 | Phase commands re-gated mid-run by clarification | kit | B-06 |
| B-09 | Semantic review lenses; `/kit-review` targets (PR/MR, files); `/kit-audit`; full MCP review lifecycle (`start`, `verify`); Rails migration, tenancy and job rules | kit + rails pack | after the P0 items |
| B-10 | Host formats. **Verified** against official pages read in full: OpenCode commands in `.opencode/commands/` (project) and `~/.config/opencode/commands/` (user), Markdown with `description`, `agent`, `model`, `subagent`, `subtask` (opencode.ai/docs/commands); OpenCode MCP under `mcp.servers.<name>` with `type: "local"`, `command` as an array and `environment` as an object (opencode.ai/docs/mcp-servers). Cursor project commands at `.cursor/commands/<name>.md` (cursor.com/changelog/1-6, path only). **Still unverified:** the OpenCode file name (the MCP page shows `opencode.jsonc` and never names `opencode.json`); whether the user's OpenCode runs the V2 layout the page describes; the Cursor command frontmatter and argument syntax (the kit writes plain Markdown and a words-only argument note); whether Cursor's "migrate commands to skills" (linked from the changelog) replaces commands; Cursor MCP `mcpServers` shape (search excerpt of cursor.com/docs/mcp only). `docs.cursor.com/en/agent/chat/commands` returns 308 and was not read. Needs: an OpenCode version check, and a read of the Cursor commands and skills pages |
| R-01 | `develop` stage in `WORKFLOW_STAGES` | kit | — |
| R-02 | `route_prompt` / `get_skill` through the kit gateway with read-only grants | kit + rails pack | R-01, and the stack-pack loader (landed) |
| R-03 | `bin/verify-change` JSON adapter (`incomplete` never passes) | rails pack + kit | — |
| R-04 | Full-pack install with support assets; `kit setup . --host auto` | kit | the stack-pack conformance (CL-02) |
| S-01 | ci-agent CIA-001..009 (artifact-review; issue-fix policy preflight first). CIA-001 preflight is already present. | ci-agent | M0 contracts first; human-gated autofix only |
| S-02 | ruby-agent-skills RAS-001..009 (inventory, ledger, rubric, daily and weekly workflows) | ruby-agent-skills | M0 contracts |
| S-03 | ollama-sdk SDK-001..004 (canaries) | ollama-sdk | — |
| M-01 | kit-bridge strict parsers for `ecosystem-status/1`, `human.clarification` and review freshness; pane, band, `/nemesis`, `/nemesis doctor`; failures render as "unavailable", never "passed" | agentic-mods | kit items above are on a committed branch |
| M-02 | `kitd` and PostgreSQL | kit | B-01 |
| M-03 | Memory: ownership established in ADR-ECO-009 (`agent-memory-kit` canonical owner via `AgentMemoryPort`, superseding ADR-0031 §§ 1, 2, 4); integration gated on MEM-018 and MEM-019 | agent-memory-kit | MEM-018 (MemoryPort conformance), MEM-019 (SQLite driver, loopback provider, persisted projectId, version pins) |
| E-01 | Benchmark (#46), the precondition for #47 and #48 | kit | — |
| E-02 | Host conformance suite | kit | — |
| E-03 | Nexum NX-001..004 with held-out tasks | kit | — |
| E-04 | Review precision and recall corpus | kit | B-09 |
| E-05 | Real Rails app evaluation lane (`bin/rails-app-eval`, lanes A/B/C, tickets T1–T4, grader that rejects new `app/services/**`) | agentic-rails-pack | CL-02 |
| X-01 | Issues #45, #49 (isolation), #50 | kit | per issue text; not re-verified here |
| X-02 | run-observer; marketplace ownership clean-up (ADR-ECO-003); import provenance | kit | — |
| X-03 | ObjectGraph (`objectgraph-mcp`) | separate repo | benchmark-gated (E-01). The quoted results are UNVERIFIED. |
| CL-01 | `agentic-rails-pack` MCP launch command (installable executable) so it can join `catalog-extras.json` | agentic-rails-pack | a launchable entry point |
| CL-02 | `stack-pack/pack.yml` with `supersedes: [ruby-rails]`, Tier-1 argv commands, scanner policy (rubocop, brakeman, bundle-audit required; reek optional), retire `manifest.yml` with its verifier and tests, a CI conformance job that loads the pack in the kit | agentic-rails-pack | the stack-pack loader path (landed in this slice) |
| CL-03 | Evidence-First content extending `rails-architecture`, `ruby-service-objects`, `ruby-clean-code`, `ai-code-review`, `change-review`; RuboCop correction (`Style/RescueStandardError` does not ban `rescue StandardError`); eval and routing cases; no book text copied | agentic-rails-pack | CL-02 |

## 4. Unverified

These could not be confirmed from a source. Nothing depends on them in shipped code.

- **Cursor.** The docs fetch failed: `cursor.com` and `docs.cursor.com` redirected to other hosts. The command directory, the `.cursor/mcp.json` shape and the rule frontmatter are therefore UNVERIFIED. Cursor ships **rules-only** for `/kit-*` commands. Its instruction and rules output is written, but no command file is claimed to work in Cursor. This is a Tier C host: no edit interception is claimed.
- **Antigravity (agy) and Codex.** Activation is through instructions and skills. Not verified against a live host.
- **Live-agent lane.** No run with a real assistant host was performed. The end-to-end checks were CLI-level in temp directories.
- **Claude Code plugin test.** `claude plugin validate` and `claude plugin test` were not run in this slice.
- **MEMORY_SCOPE** (a pasted claim about agent-memory-kit): no source located.
- **ObjectGraph quoted results**: no benchmark artifact reviewed.

## 5. `/kit:` naming drift (ADR-0013)

Shipped host slash commands are `/kit-feature`, `/kit-fix`, `/kit-resume`, `/kit-audit`, `/kit-maintainer` and `/kit-onboarded`. A `/kit:` name for any other workflow describes a planned workflow, not an installed command, and must not be presented as one.

Fixed in the commit that adds this file:

| Location | Disposition |
|---|---|
| `packages/cli/src/commands/refactor.ts` | Reworded: the refactor workflow is not yet a shipped host command. The lifecycle guidance is unchanged. |
| `packages/cli/src/commands/refactor.test.ts` | Assertion updated to the new wording. It now asserts the output has no `/kit:` form. |
| `packages/cli/src/commands/optimize.ts` | Reworded the same way. |
| `packages/contracts/src/application/application-state.ts` | Comment: the app workflow is not yet a shipped host command. |
| `packages/contracts/src/maintenance/bug-report.ts` | Comment: `/kit:fix` is now `/kit-fix`, which ships. |
| `packages/contracts/src/maintenance/performance-baseline.ts` | Comment reworded the same way as optimize. |
| `README.md` (note under the CLI commands) | Reworded: the refactor and optimize workflows are not yet host slash commands. |
| `fixtures/fixture-node-fullstack/README.md` | `/kit:feature` is now `/kit-feature`, which ships. |

Intentionally kept:

| Location | Reason |
|---|---|
| `docs/adr/ADR-0013-cli-vs-slash-commands-distinct.md` | Carries the amendment and states the withdrawn form. |
| `docs/architecture/NEMESIS_PROGRAM.md` (A-002) | States that the colon form is withdrawn. |

Tracked, not rewritten (ID N-01). Each names a workflow that is planned, not shipped. Rename a name to its hyphen form only when that workflow ships as a host command.

| Location | Count | Why not rewritten now |
|---|---|---|
| `docs/adr/ADR-0006-independently-installable-plugins.md` | 4 | ADR: historical decision record. Change it with a new ADR, not an edit. |
| `docs/adr/ADR-0008-project-yml-configuration.md` | 1 | ADR: historical. |
| `docs/adr/ADR-0010-one-engine-many-entry-points.md` | 5 | ADR: historical. |
| `docs/adr/ADR-0012-separate-bugfix-refactor-state-machines.md` | 11 | ADR: historical. |
| `RESEARCH.md` | 39 | Historical design record. Not rewritten. |
| `docs/workflows/WORKFLOWS.md` | 8 | Living doc of the planned workflow set (`app`, `spec`, `refactor`, and others). Rename per workflow when it ships. |
| `docs/modules/MODULES.md` | 7 | Living doc of planned modules. Same rule. |
| `docs/roadmap/ROADMAP.md` | 6 | Roadmap: planned names. Same rule. |
| `docs/product/PRODUCT.md` | 4 | Product intent. Same rule. |
| `docs/testing/TESTING.md` | 1 | Same rule. |
| `docs/requirements/REQUIREMENTS.md` | 1 | Same rule. |

## 6. Known gaps in shipped code

- **Review waivers.** Enforced in core: a non-human or missing actor is refused. The `sdlc-guard` hook does not classify `kit review --waive` as human-only (B-07).
- **Clarification.** Fail closed for new features: a feature with no elicitation record is gated on every applicable blocking question. A feature that predates the gate is exempt only through `kit elicit <ID> --exempt --reason "<text>"`, which a declared agent host cannot run. Phase commands are not re-gated after the start (B-08). The record and the exemption are files, so an agent with write access can hand-edit them (B-01). There is no profile-level `elicitation.required` (B-06).
- **`human.clarification`** is an additive value in `NextRequiredActionSchema`. Schema version stays 1. Hosts must treat an unknown action as a stop.
- **Pack lock.** Proves integrity against the lock, not authorship. The `Edit`/`Write` path into `.ai-kit/**` is now governed (`ed426b6`), but a `Bash` write is not (B-01).
- **Review verify vs gate.** `verify` requires HEAD == pinned revision; the feature gate checks content freshness only. This split is deliberate and documented in section 2.
- **Control-plane writes via Bash: residual gaps.** The scan (`d040378`) is token-level and cannot see a path a program builds at run time (`python -c`, `node -e`, `git apply`), a symlink, or a glob that reaches `docs/` without naming it. It also governs every non-read-only program that names `.ai-kit`, so a `git` or `npm` command naming it asks. That cost is intended (fail closed). Pin checks and the core criteria-lock check are the backstop for what the scan cannot see.
- **sdlc-guard version fields disagree.** `plugins/sdlc-guard/.claude-plugin/capabilities.json` says `0.8.0`; `plugin.json` says `0.9.1`. Both were already on `main` (merge `639f320`), so this is not from this branch. Not changed here, because the right value needs a release decision.
