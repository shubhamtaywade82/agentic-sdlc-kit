# Rails code intelligence

Install the Rails Flow Explorer server **once per user**. Each Rails project then selects it with one
section in `.ai-kit/project.yml`. The assistant reaches it through the kit's MCP server, and every call
goes through the kit's broker, so grants, approvals and the execution record apply to each one.

Status: each step is implemented and covered by the kit's tests. The end-to-end run against a Rails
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

```bash
cd ~/projects/my-rails-app
kit init .                            # only if .ai-kit/project.yml does not exist yet
kit rails setup                       # adds a codeIntelligence section; never overwrites one
kit rails doctor                      # checks every link, ending with a real rfe_health call
```

`kit rails setup` writes:

```yaml
codeIntelligence:
  provider: rails-flow-explorer
  serverId: rails-flow-explorer
  failOpen: false
  requireFreshRevision: true
```

With `failOpen: false`, a code-intelligence call that cannot be answered **fails** instead of being
skipped. Set it to `true` if the workflow should continue without architecture context.

## 4. Connect the assistant to the kit

Point the assistant's MCP configuration at `kit mcp`, with the project as the working directory. The
exact keys depend on the host; `kit host` manages instruction surfaces, not the MCP entry.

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

## Known limits

- **Not yet available:** an approval command for gated external calls. Until one exists, every
  gated capability is blocked for every caller.
- **Not yet available:** live discovery. `kit_external_list` reports the registry's grants, not the
  tools a server currently advertises.
- **Not yet available:** named profiles (`kit mcp profiles`).
- **Each kit call starts a fresh process** for the server and for `rails-ai-context`. Measured latency
  is in the verification notes; a persistent session is not implemented.
- Analysis of dynamic dispatch (`send`, `public_send`, metaprogramming, runtime-only callbacks) is
  reported as unverified, not resolved.

## Verification

- Kit: `pnpm run verify` covers architecture, build, lint, typecheck and tests.
- End to end: pending. The Rails acceptance run is recorded in the pull request when it completes.
