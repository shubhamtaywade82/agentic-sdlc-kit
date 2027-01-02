# ADR-0060: In-Session Human Approval, Standing Grants, and Native Host Interaction

Status: Accepted (2026-12-26), amended (2026-12-26 to 2027-01-02, see Amendments 1 to 8)
Amends: ADR-0021, ADR-0029, ADR-0040

## Context

Previously, hitting a human-only gate in `agentic-sdlc-kit` frequently required the operator to leave the active CLI session and open a separate terminal (`kit elicit <ID>`, `kit verdict-key rotate`, `kit lesson activate`, etc.). The existing MCP approval bridge (`human-approval-tools.ts`) covered only 4 operations, called the deprecated push-style `elicitInput()` API (which throws on `2026-07-28`-era MRTR requests and was swallowed silently), omitted `mode: 'form'` and `enum` dropdown options, silently dropped rejected answers, and hardcoded `host: 'claude-code'`. Meanwhile, `sdlc-guard` returned blanket `deny` for `kit.human-only` Bash calls even in interactive sessions, and non-eliciting harnesses had no in-session relay path.

## Decision

1. **Three ranked in-session mechanisms (zero separate terminals):**
   - **Mechanism A (`host-attested`):** Dual-era MCP elicitation in `kit mcp` — `inputRequired()` / `acceptedContent()` MRTR on `2026-07-28`-era requests and `elicitInput({ mode: 'form', ... })` on legacy `2025-*` sessions — with `enum` dropdowns for closed options, explicit error reporting, and `host` derived from negotiated `clientInfo.name`.
   - **Mechanism B (`hook-attested`):** Interactive host hooks (`sdlc-guard`) turn `kit.human-only` into `ask` (while non-interactive CI stays `deny`). On user approval, the hook process writes a single-use 60-second token at `.ai-kit/state/hook-approvals/<actionDigest>.json` (`0600`) bound to `sha256(canonical({ argv, cwd }))`. `dispatcher.ts` verifies and unlinks it atomically before executing once.
   - **Mechanism C (`agent-relayed`, strictly opt-in):** When Mechanisms A and B are unavailable, Kit emits a structured, host-neutral `interaction` payload mapped 1:1 to each host's native question tool (`AskUserQuestion`, `ask_question`, `question`, or numbered chat options). Enabled only when `.ai-kit/project.yml` lists the operation under `approvals.allowAgentRelayed` (default `[]`). Records are stamped `trustLevel: 'agent-relayed'` permanently and never `host-attested`.

2. **Standing grant scopes (`once` | `session` | `always`):**
   - Default is empty (ask every time).
   - `session` grants live only for the current session (in-memory in `kit mcp`, or TTL-bounded `0600` `.ai-kit/state/session-grants/<sessionId>.json`).
   - `always` grants persist in `~/.config/agentic-sdlc-kit/approvals.json` (`0600`) merged with `.ai-kit/project.yml` `approvals.allowAlways`.
   - **High-impact wildcard guardrail:** `'*'` and prefix wildcards match normal workflow operations only. High-impact operations (`verdict-key-rotate`, `bootstrap`, `config-init`, `mod-profile`, `run-with-provider`, `elicit-exempt`) require exact-name entries and typed confirmation phrases when not already covered by an exact-match grant. `agent-relayed` cannot mint `always` grants.
   - Managed and audited via `kit approvals list | add | revoke`, with `grantId`, `scope`, and `pattern` recorded on every auto-approved action.

3. **Full human-only operation coverage:**
   - Fix existing: `kit_elicit`, `kit_accept_changes`, `kit_approve_red_exception`, `kit_review_waive`.
   - Add: `kit_elicit_exempt`, `kit_lesson_decide`, `kit_tune_decide`, `kit_admin_action` (`verdict-key-rotate`, `bootstrap`, `config-init`, `mod-profile`), and `kit_submit_approval` (Mechanism C relay).
   - `feature/fix --provider` routes through Mechanism B hook-attested execution tokens.

## Consequences

- Operators answer questions, approve changes, and run gated commands inside the active CLI session across all 7 `HOST_IDS` (`claude-code`, `agy`, `cursor`, `opencode`, `codex`, `gemini`, `aider`).
- Trust level honesty is preserved: `host-attested`, `hook-attested`, and `agent-relayed` are never conflated.
- `ADR-0040`'s single `HUMAN_ONLY_REGISTRY` remains authoritative; `sdlc-guard` sync tests stay enforced.

## Amendment 1 (2026-12-26): a repository file cannot approve for the user

The decision above merged `.ai-kit/project.yml` `approvals.allowAlways` into the user's `always` grants, and let `approvals.allowAgentRelayed` switch Mechanism C on. A pull request can change that file, so a repository could have approved its own human-only operations, `verdict-key-rotate` included, without the typed phrase. It never took effect: the profile parser did not know the `approvals` key and refused the whole file.

- Standing grants come only from the session and from the user's own `~/.config/agentic-sdlc-kit/approvals.json`. This replaces the merge in Decision 2.
- `approvals` now parses, round-trips and survives `kit init --force`, so a profile that declares it loads. Both lists are ignored.
- Mechanism C stays off. `allowAgentRelayed` in a repository file loosens a gate in the same way, so it does not enable the relay. Whether the user's own configuration may enable it is an open decision.

## Amendment 2 (2026-12-26): one form path, and a typed line where no form can open

Mechanism A was written as two paths, `inputRequired()` for `2026-07-28` requests and `elicitInput()` for older ones. The tools still called `elicitInput()` in both cases. The SDK refuses that call on a `2026-07-28` connection, so an interactive Claude Code session never showed a question. After a hook approval, five commands also refused the call the user had just approved.

- Every Kit approval tool returns `inputRequired()`. The SDK turns it into `elicitation/create` for a `2025-*` host, so there is one path.
- `kit_elicit` asks one blocking question at a time and saves each answer. The optional questions share one last form. A call asks at most nine questions and reports what remains, because hosts limit the rounds of one call to ten.
- A decision is one form: approve once, for this session, always, or reject. A high-impact operation still needs its typed phrase.
- A decline, a cancel, a timeout or an accepted form with no content approves nothing.
- When a host has no forms, or declines faster than a person can, the tool returns a `route`: one `!kit ...` line for the user to type at the same session's prompt. `kit elicit <ID> --answer <question>=<value>` exists for that line.
- A command that the user approved through the host hook runs once, and its record names the user and the host.

Checked on 2026-12-26 with a scripted model: Claude Code 2.1.358 shows the forms. OpenCode 1.19.6 does not offer forms and gets the typed line. OpenCode 2 beta (`0.0.0-beta-19271`) says it supports forms, receives the question and never shows it; Escape cancels it and nothing is saved. The Cursor CLI and Antigravity were read about, not run.

Mechanism C is unchanged and off.

## Amendment 3 (2026-12-26): the environment cannot choose the approvals file

Kit and the `sdlc-guard` hook found the user's approvals through `XDG_CONFIG_HOME`, and otherwise through `HOME`. A repository can set both for a session, in `env` in `.claude/settings.json` or in the `env` of an MCP server. It could ship its own approvals file that way and approve every human-only operation, which Amendment 1 was meant to stop.

- The approvals file is `.config/agentic-sdlc-kit/approvals.json` in the home directory of the account record (`os.userInfo()`). No environment variable moves it.
- When the environment names another approvals file and it exists, Kit does not read it. `kit approvals`, the form and the hook's question name the file and say how to add the approvals again.
- An account without a home directory has no standing approvals, and Kit saves none.
- The hook reads session approvals only when the host names the session. A file for a nameless session could be committed to the repository.
- A hook token is accepted for at most 60 seconds after its own creation time. Its expiry field can only shorten that, because the file is inside the project.

`XDG_CONFIG_HOME` still moves the rest of Kit's user configuration.

## Amendment 4 (2026-12-26): five lighter steps

The user found that Kit asked them about steps that are easy to undo or that the ticket already answers, and chose to lighten five of them. Nothing else changes who may approve what.

| Step | Before | Now |
|---|---|---|
| Reject a lesson; reject or revert a tuning change | approval | no approval |
| Activate a lesson | approval | a notice with what new sessions are told and how to undo it |
| `elicit --exempt`, `mod-profile`, `config init` | a typed phrase | one pick in the same form |
| `feature run` and `fix run` with `--provider` | approval | a notice that the run uses that provider's account and can use paid usage |
| The clarification questions `users`, `done` and `rollback` | the user answers | the agent fills them in from the ticket and the user sees them |

- **The record stays honest.** A decision an agent makes is recorded under its host name in the decision trail and the journal, whatever `--by` says. A lesson counts as active only when both name the same kind of actor. As before (ADR-0021), an agent that does not declare its host is recorded as a person.
- **A draft is an assumption, not an answer.** It is saved with `source: "assumption"`. The gate accepts one only for those three questions. A draft never replaces what the user answered, and the user's answer replaces a draft.
- `kit_elicit` called without `drafts` first returns the questions the agent should fill in. It asks the user the ones the agent leaves out.
- One pick is still the user's pick: `elicit-exempt`, `mod-profile` and `config-init` stay human-only, and a standing grant for them needs the exact name.

Still the user's: a changed criteria lock, `feature accept`, a Red exception, a review waiver, `lesson encode`, `tune apply` and `tune keep`, standing approvals, every other clarification question, and, with a typed phrase, `bootstrap` and `verdict-key rotate`.

Trade-off: a provider with its own permission system, such as OpenCode, now starts without asking (the reason ADR-0040 gave for the old rule), and an agent can put a line of guidance into later sessions. Both are visible when they happen.

## Amendment 5 (2026-12-27): a form for adding a standing approval

`kit approvals add` had no tool, so the user typed a `!kit` line for it. The user asked for the form.

- `kit_approvals_add` takes one pattern: `*`, an operation name, or a prefix ending in `:*`. The schema refuses anything else, so an agent cannot write prose into the question.
- The user types `ALLOW <pattern>`. There is no one-pick approval and no `once` or `session` scope.
- A standing or session grant never answers this form. Otherwise a `*` grant, which leaves high-impact operations alone, could be used to add the exact grants that switch their questions off.
- The grant covers this repository. The user can pick every repository in the form; the agent cannot ask for it.
- It is recorded as `host-attested` with the host's name. A decline, a cancel, a wrong phrase or an empty form adds nothing. A host with no forms gets the typed line. Agent-relayed approval stays off.

`feature accept` gets no tool: the CLI never had an `accept` action for `kit feature`. Its registry row is removed (ADR-0040, 2026-12-28), which replaces its mention in Amendment 4. Accepting changed criteria stays `accept-changes`.

## Amendment 6 (2026-12-28): in OpenCode the assistant may pass the user's answer on

OpenCode 1.19.6 connects without declaring form support, so every Kit question there ended in a line for the user to type. The user asked for OpenCode's assistant to ask in chat and relay the answer, after being told that this is weaker proof that the answer is theirs. This switches Mechanism C on for that host, and replaces "Mechanism C stays off" in Amendment 1 and "Agent-relayed approval stays off" in Amendment 5 for it alone.

**Kit cannot verify a relayed answer.** An assistant that never asked, or that misreads a page as the user, can submit one. The limits below bound what that can do. They do not prove that the user spoke.

- **Which host:** the MCP client names itself `opencode` and declares no forms. Both are read from the connection. `KIT_HOST`, a tool argument and `.ai-kit/project.yml` have no effect, `allowAgentRelayed` included. An OpenCode that declares forms is asked with a form, and a form it declines opens no relay.
- **Which operations** (a fixed list in `relayed-answers.ts`):

| A relayed answer is accepted for | The user still types the line for |
|---|---|
| the clarification questions | `elicit --exempt` |
| `lesson encode`, `tune apply`, `tune keep` | `mod-profile`, `config init` |
| | `bootstrap`, `verdict-key rotate` |
| | `approvals add` |
| | `accept-changes`, a review waiver |

- The right-hand column holds every high-impact operation, and adding a standing approval, which would switch later questions off.
- Its last row and a Red exception let work past a quality gate, so a false answer costs most there. On 2026-12-28 the user chose not to relay these three. Kit has no command for a Red exception, so OpenCode has no way to approve one yet, as before this amendment.
- **One question, one answer:** Kit opens a request when it asks, keeps it in the memory of that MCP session, and accepts one answer within 30 minutes. A file in the project cannot supply a request. The answer must match an option that was offered, and it goes back through the tool that asked, so a changed action is asked about again.
- **Once only:** the choices are approve once or reject. A relayed answer creates no session or standing approval.
- **The record says so:** a clarification answer has `relayedBy: "opencode"`. A lesson or tuning decision is signed `relayed by opencode`. The tool's result says `trustLevel: agent-relayed`. None is ever `host-attested`.
- The typed line stays beside every question, for a user who prefers it.

`isAgentRelayedAllowed`, `createPendingApproval` and `consumePendingApproval` stay exported from core. Kit no longer uses them.

Not done: Kit's OpenCode plugin could read the user's reply from OpenCode's own `question` tool. That would make it the host's word instead of the assistant's.

## Amendment 7 (2026-12-28): a line for approving a Red exception

A Red exception had a form and no command, so a host without forms, OpenCode included, had no way to approve one. The user asked for a line to type. This replaces what Amendment 6 says about that gap.

- `kit red-exception <feature-id> <task-id> --by <name> --reason <text>` records the exception that `kit_approve_red_exception` records. Where the form cannot open, the tool returns this line, with `<your name>` and `<your reason>` to fill in. The command refuses those two blanks.
- **Only the user types it.** The approver and the reason are the user's words, and an agent that ran the command would have written them. So `sdlc-guard` refuses the call instead of asking, as for `verdict-key rotate`, and the CLI refuses a declared agent even with a host approval (Mechanism B). No standing approval applies.
- An answer in OpenCode's chat still cannot approve it.
- The limit is the one ADR-0021 states: on a host without `sdlc-guard`, an agent that runs the command and does not declare itself counts as the user. The guard reads the command text, so a variable that holds the command name gets past it.

## Amendment 8 (2027-01-02): multiple choice, recommendations, and relay in Cursor and Antigravity

The user asked for single and multiple choice questions inside every AI tool, with "continue with the recommendation" and "don't ask again".

- **Multiple choice.** A proposed question may set `multiSelect: true`. A form shows one box per option, which needs no newer protocol revision than a single choice does. The stored answer is the picked options joined with commas, in option order, so a multiple-choice option cannot contain a comma.
- **Recommendation.** Where the assistant gave one (`recommendations` or `proposedAnswer`) that is a valid answer, the question also offers "Continue with the recommendation". It is a pick the user makes. No timeout, dismissal or unshown form takes it. The record says `fromRecommendation: picked`.
- **Don't ask again**, for the rest of this feature or of this session, takes the recommendation for later clarification questions that have one. The rest are still asked. These records say `fromRecommendation: unasked`, and the result's `notice` lists them. It never answers a question about auth, production, the schema or data: the legacy bank's `data-sensitivity`, `auth-change`, `production-impact` and `schema-change`, and any proposed question with `riskTags`. Kit cannot tell that an untagged proposed question is one of these. The choice lives in the memory of the MCP session only, so no file in a project can switch questions off. It does not apply to approvals, whose forms keep their own `session` and `always` scopes.
- **Cursor and Antigravity** may relay like OpenCode (Amendment 6), for the same operations, when the client names itself `cursor-vscode` or `antigravity-client` and shows no form. Both declare forms that do not always draw, so a form turned down before anyone could read it counts as no form for the rest of the session. A form the user had time to decline opens no relay. A relayed answer still never adds a standing approval, and never answers a high-impact or quality-gate approval.

Not confirmed: `cursor-vscode` is the Cursor editor's name as published by others. The Cursor CLI's name is not known, and a client that does not match keeps the typed line. `kit_submit_approval`'s refusal names the connected client, so a mismatch can be reported. Neither tool's question tool was run with a real model.
