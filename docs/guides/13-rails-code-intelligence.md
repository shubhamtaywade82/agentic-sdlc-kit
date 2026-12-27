# Rails code intelligence

Install the Rails Flow Explorer server **once per user**. Each Rails project then selects it with one
section in `.ai-kit/project.yml`. The assistant reaches it through the kit's MCP server, and every call
goes through the kit's broker, so grants, approvals and the execution record apply to each one.

Status: each step is implemented and covered by the kit's tests, and an end-to-end run against a Rails
application is recorded under "Verification". Items marked **not yet available** are not implemented.

## 1. Install the server (once per user)

Requires Node.js 24 or later and Ruby with `rails-ai-context`:

```bash
gem install rails-ai-context          # the Rails analysis dependency, on PATH
# from a checkout of rails-flow-explorer:
scripts/install-mcp.sh                # builds, deploys to ~/.local/share/rails-flow-explorer/mcp,
                                      # links rfe-mcp into ~/.local/bin, and runs its preflight
```

Check it: `rfe-mcp --check` prints one line per requirement and exits non-zero if any fails.

## 2. Register the server with the kit (once per user)

```bash
kit mcp install rails-flow-explorer   # writes the catalog definition to the user registry
kit mcp registry                      # lists what is installed, with its tools and approvals
```

The user registry is `$XDG_CONFIG_HOME/agentic-sdlc-kit/mcp/servers.json` (or `~/.config/...`). It holds
commands, limits, tool grants and environment variable **names**. It never holds values.
`kit mcp install` refuses to replace a changed definition unless you pass `--force`.

## 3. Select the provider in a Rails project

The command is generic (`kit codeintel`, ADR-0045): the Rails facts — provider and server ids,
the recommended policy, the health call — arrive from the `ruby-rails` stack pack shipped with the
CLI (`packages/cli/packs/ruby-rails/pack.yml`), which also detects a Rails repository by
`config/routes.rb`. `kit rails setup` from earlier versions is `kit codeintel setup`.

```bash
cd ~/projects/my-rails-app
kit init .                            # only if .ai-kit/project.yml does not exist yet
kit codeintel setup                   # adds a codeIntelligence section; never overwrites one
kit codeintel doctor                  # checks every link, ending with a real rfe_health call
kit codeintel list                    # shows every contributed provider, and which are detected here
```

`rfe_health` also checks the RFE contract version. The kit is tested against RFE schema `1.0`, and any other
answer fails the doctor. To run the cross-repo acceptance check against a real `rfe-mcp` (Rails Flow Explorer on Node 24,
on `PATH`), run `KIT_RFE_ACCEPTANCE=1 pnpm --filter @agentic-sdlc-kit/cli exec vitest run src/commands/code-intelligence-acceptance.test.ts`. Without the variable
the test is skipped.

`kit codeintel setup` writes:

```yaml
codeIntelligence:
  provider: rails-flow-explorer
  serverId: rails-flow-explorer
  failOpen: true
  requireFreshRevision: true
```

`kit init` writes the same section for a Rails profile, so a new project gets one default whichever
command runs first. With `failOpen: true` (the default), a code-intelligence call that cannot be answered
returns `unavailable`, and the workflow continues without architecture context. The deterministic test,
lint and typecheck commands remain the blocking gates.

For an unattended or regulated run, set `failOpen: false`. A call that cannot be answered then **fails**
instead of being skipped, so architecture discovery becomes a hard requirement. `requireFreshRevision:
true` stays on either way: it refuses answers for a revision the index no longer matches.

## 4. Connect the assistant to the kit

Run `kit host install <host>` so the assistant has both the kit's standing protocol and `kit mcp` wired with the paths to `kit`, `rfe-mcp`, `node`, and `rails-ai-context`:

- **Cursor:** `kit host install cursor --dir .` writes `.cursor/rules/sdlc.mdc` and the `kit` server in `.cursor/mcp.json`.
- **Claude Code:** `kit host install claude-code --scope project --dir .` writes slash commands/skill and the `kit` server in `.mcp.json` (plus `kit install` links runtime plugins into `.claude/plugins/`, which Claude Code does not load by itself: see [HOST_INTEGRATIONS.md](../HOST_INTEGRATIONS.md), Step 1).
- **Antigravity (AGY):** `kit host install agy` writes `~/.gemini/skills/agentic-sdlc-kit/SKILL.md` and registers `kit` in `~/.gemini/antigravity-cli/mcp_config.json` and `~/.gemini/config/mcp_config.json`.
- **Gemini CLI:** `kit host install gemini` writes `~/.gemini/GEMINI.md` and registers `kit` in `~/.gemini/settings.json`.
- **Codex / OpenCode / Aider:** `kit host install codex`, `kit host install opencode`, or `kit host install aider --dir .` installs the standing protocol into `AGENTS.md` / `CONVENTIONS.md`; point their MCP config at `kit mcp`.

## Tools

Code intelligence (answered by the project's provider; `disabled` when no provider is selected,
`unavailable` when it cannot answer and `failOpen` is true):

| Tool                      | Answers                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------- |
| `kit_code_health`         | Whether `rails-ai-context` is reachable, with its version                          |
| `kit_code_search`         | Symbols for a feature query, each with its reason: `label`, `file` or `entrypoint` |
| `kit_code_graph`          | A bounded feature-flow graph slice with confidence and evidence per edge           |
| `kit_code_symbol`         | One symbol with incoming and outgoing relationships                                |
| `kit_code_source`         | A bounded source range; secret files and paths outside the repository are refused  |
| `kit_code_path`           | The shortest relationship path between two symbols (`[]` means none exists)        |
| `kit_code_impact`         | Direct and transitive callers, data dependents and related tests for one symbol    |
| `kit_code_changed_impact` | The blast radius of the files passed in (the kit never reads the working tree)     |
| `kit_code_explain`        | The edge between two symbols, its confidence and its evidence                      |
| `kit_code_context`        | A bounded architecture pack for one feature: matches, edges, callers, tests, risks |

Gateway: `kit_external_list` shows the servers and tools the project may use, with whether each needs
approval (names only). `kit_external_call` runs one granted tool through the broker.

## Trust rules

- **The user registry defines authority.** A project may disable a server, drop tools and drop
  environment names. A project that changes a command, raises a limit, enables a disabled server, or
  adds a tool or capability is refused with `config_invalid`, and the refusal names the widening.
- **Freshness is keyed, not assumed.** RFE re-reads the repository revision and dirty-tree hash on
  each query, so an answer for an earlier state is never served as current. A result carries the
  revision it came from; `requireFreshRevision` makes a mismatch visible.
- **Static analysis is labelled.** When `rails-ai-context` cannot boot the application it serves
  static analysis, and the answer carries a notice saying so. Relationships are `inferred`, never
  reported as runtime behaviour.
- **Index refresh is lifecycle-only.** `code_index.refresh` is gated by default, and the gateway refuses
  it for the assistant.

## The quick answer after an edit

`kit_code_changed_impact` with `sourceOnly: true` asks RFE to read the Ruby source alone. RFE skips
rails-ai-context, which reads the whole application again after every edit. The answer has `scope: "source"`
and holds the changed classes, their confirmed direct callers and the tests that name them.

- `notComputed` names what is absent: indirect callers, data dependencies and text references. They are
  left out, not empty. Ask without `sourceOnly` for them.
- An RFE without this mode gives its full answer, so check `scope` before you read the result as partial.

## Caller verification

Callers from `kit_code_impact` and `kit_code_changed_impact` carry a verdict:

- `verification: "confirmed"` means the Ruby source resolves a reference to the symbol in code (lexical
  scope applied). Its confidence is `explicit`, and it carries `relation` (`code`, `test`, `migration` or
  `association_class_name`) and the source `lines`.
- `verification: "unverified"` means only the provider reported the caller. It is a possible caller, and
  its confidence stays `inferred`.

Answers that touch documentation or frontend files list them in `textualReferences`, not in the callers.
`callerVerification` states the status of the check: the counts, a `reason` when it did not run, and the
`limitations` that also appear in `unverifiedRisks`. Status `skipped` means no changed symbol is a Ruby
constant, so no caller was checked. Older RFE builds do not send a verdict; their callers are shown as
before, with confidence `inferred`.

## Lists that were cut

RFE cuts long lists, such as callers after 50 entries, and says when it did. `kit_code_impact`,
`kit_code_changed_impact`, `kit_code_symbol`, `kit_code_search` and `kit_code_graph` carry that as
`truncated`, and so does each focus of `kit_code_context`:

- `true`: at least one list was cut, so more callers, dependencies or tests exist than are shown. The two
  impact answers also say so in `unverifiedRisks`.
- `false`: the provider said that every list is whole.
- Absent: the provider did not say.

## Known limits

- **Callers are static.** They come from `rails-ai-context`'s static analysis. References it does not
  resolve are absent, so an empty list is never proof of no callers; the answers say so. Measured on an
  expense feature of a real application: the two Ruby callers of the model were found, but the path from
  the controller to the model (through `current_user.expenses`) was not.
- **Text references are callers of kind `file`.** Documentation and frontend files that mention a class
  appear as `file` callers. They are text matches, not runtime callers. Read the `kind`.
- **Search includes weak entrypoints.** An expense search returned sixteen `entrypoint` services and
  controllers beside nine direct matches. Each result states its `matchedBy`; read it before relying
  on an entrypoint.
- **Impact is anchored to class names; search is not.** Symbol and changed-file impact are analysed
  under the class name, so the feature wording cannot hide callers. Search results still depend on the
  feature words.
- **Not yet available:** an approval command for gated external calls. Until one exists, every gated
  capability is blocked for every caller.
- **Not yet available:** live tool discovery (`kit_external_list` reports the registry's grants), and
  named profiles (`kit mcp profiles`).
- **`kit init` found no test commands** for the originally measured Rails project (`Commands: (none)` in that historical run); since `v1.17.0`, `kit init` now detects `bundle exec rspec` / `bin/rails test` and `bundle exec rubocop` automatically from `spec/` / `test/` and `.rubocop.yml`.
- **Each call starts a fresh process.** Warm calls took about 0.4 to 0.6 s; the first analysis of a
  project took about 4 s. A persistent session is not implemented.
- **Static analysis when the app cannot boot.** When `rails-ai-context` cannot load the application's
  gems, answers carry a notice, and runtime-only data is unavailable.

## Verification

Kit: `pnpm run verify` covers the architecture check, build, lint, typecheck and tests. On the final
commit the suites report 579 CLI tests and 818 core tests passing.

End-to-end run on a read-only copy of a Rails application (the `expense` feature: routes, controller,
model, table, tests), each result checked against a grep of the same source:

| Question                             | Answer                                                 | Against grep               |
| ------------------------------------ | ------------------------------------------------------ | -------------------------- |
| Feature symbols                      | model, table, controller, five routes, controller test | all present                |
| Model associations                   | `has_many` / `belongs_to` / `depends_on`, explicit     | correct                    |
| Direct Ruby callers of the model     | `Ai::Tools::CoreHandler`, `SettlementPaymentService`   | both present               |
| Transitive caller                    | `Api::V1::SettlementCasesController`                   | present                    |
| Changed controller: routes and tests | five routes; controller test                           | five routes; test present  |
| Controller to model path             | none                                                   | not resolved (known limit) |
| `.env` read                          | refused, reported as `refused`                         | refusal correct            |

Changes to the answer under different wording: before the fix, `expense` gave no callers and `Expense`
gave eleven. Both now return the same answer.

Assistant run: Claude Code, headless, with the kit's MCP server and only the code-intelligence tools
allowed. It made eight tool calls, edited nothing, and separated explicit from inferred relationships.
The source checkout remained clean.

Implementation workspace (a disposable worktree): Red, Green and Refactor for a calendar-month check on
the expense list. Red: the test failed with `Date::Error: invalid date` at the model. Green: a
422 response from the controller. Refactor: the check moved into a predicate. The controller and the
settlement service tests then passed: five runs, twenty-seven assertions. The kit's own TDD recorder was
not used here, because the project has no configured test command.

Latency measured through the kit's MCP server: warm calls 0.4 to 0.8 s; first search 3.8 to 4.2 s;
context pack 1.5 s.
