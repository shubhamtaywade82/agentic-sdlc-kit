# MCP integration

The kit uses the Model Context Protocol in two directions. Both are governed by ADR-0029.

1. **The kit as a server.** `kit mcp` serves the typed tools in `AGENT_TOOL_NAMES` to a host over stdio: the workflow tools (`kit_next`, `kit_phase`, `kit_status`), the read-only context tools, `kit_learning_record`, the `kit_code_*` code-intelligence tools (answered from Rails Flow Explorer when the project has a `codeIntelligence` profile), and the `kit_external_list` / `kit_external_call` gateway to the external MCP servers that section 2 describes. The README's "Agent tools over MCP" section lists them, and a test keeps that list equal to the registry. The list is not repeated here, so this page cannot drift from the registry.
2. **The kit as a client.** The kit can call tools on external MCP servers, but only those that a project names in `.ai-kit/mcp-servers.json` and grants tool by tool. Nothing is discovered, installed, or started automatically.

## 1. Register the kit with a host

**Claude Code** reads `.mcp.json` at the project root. `kit host install claude-code --scope project --dir .` writes the entry below with this machine's absolute `kit` path and `PATH`, so that file is machine-specific; see `docs/HOST_INTEGRATIONS.md`. The example shows the minimal hand-written form:

```json
{
  "mcpServers": {
    "agentic-sdlc-kit": { "command": "kit", "args": ["mcp"] }
  }
}
```

**Cursor** reads `.cursor/mcp.json` at the project root, which is shared with the team when committed. The same server entry applies. Cursor's documentation describes this location, and it also reads `~/.cursor/mcp.json` for all projects. Project-level entries take precedence over global ones with the same name. `kit host install cursor` writes the kit's entry here with this machine's paths, so the file is machine-specific; see `docs/HOST_INTEGRATIONS.md`.

**Antigravity (AGY) & Gemini CLI** also receive the `mcpServers.kit` entry at user scope: `kit host install agy` updates `~/.gemini/antigravity-cli/mcp_config.json` and `~/.gemini/config/mcp_config.json`, while `kit host install gemini` updates `.gemini/settings.json`, preserving all existing servers and settings.

## 2. Name external servers in the kit's registry

`.ai-kit/mcp-servers.json` is the project's registry. Each server is spawned directly, without a shell. Its environment is the SDK's default set (`HOME`, `PATH`, `SHELL`, `TERM`) plus the variables named in `envAllowlist`. Its stderr is discarded. `timeoutMs` bounds each step separately (connecting, listing tools, calling the tool), so a call's worst case is about three times that value.

This is the read-only reference filesystem server, which was checked against the real package (see "Verification" below):

```json
{
  "schemaVersion": 1,
  "servers": [
    {
      "id": "fs-fixture",
      "command": "npx",
      "args": [
        "-y",
        "@modelcontextprotocol/server-filesystem@2.4.1",
        "--read-only",
        "fixtures/fixture-node-fullstack"
      ],
      "envAllowlist": ["HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS", "NPM_CONFIG_USERCONFIG"],
      "protocol": "legacy",
      "timeoutMs": 60000,
      "maxOutputBytes": 262144,
      "tools": [
        { "name": "read_file", "capability": "repository.read" },
        { "name": "read_text_file", "capability": "repository.read" },
        { "name": "list_directory", "capability": "repository.read" },
        { "name": "directory_tree", "capability": "repository.read" },
        { "name": "search_files", "capability": "repository.read" },
        { "name": "get_file_info", "capability": "repository.read" }
      ]
    }
  ]
}
```

Notes on that entry:

- Relative paths resolve against the project root, the working directory the kit gives the child process.
- `envAllowlist` names the sandbox's network variables because `npx` cannot reach the registry without them in some environments. Without them, the server never answers. Add or remove names to match your own environment. Keep credentials out of the registry.
- The package declares `node >=24`. It runs on Node 22 with an npm warning, which the smoke run showed.
- Only the six tools above are granted. The server also offers `read_multiple_files`, `list_allowed_directories` and others, and a tool that is offered but not granted is refused.

Run `kit mcp servers` to see what each server may do. It starts no process.

### Code intelligence (Rails Flow Explorer)

For Rails projects, `kit feature <ID> verify` can record a revision-bound impact snapshot of the working-tree changes, at `.ai-kit/runs/<ID>/code-intelligence/`, using `rfe-mcp`. It needs both of these:

1. In `.ai-kit/project.yml`:

   ```yaml
   codeIntelligence:
     provider: rails-flow-explorer
     # optional, with defaults: serverId rails-flow-explorer, failOpen true, requireFreshRevision true
   ```

2. In `.ai-kit/mcp-servers.json`, a server with that `serverId` (`kit mcp init-rfe` writes this reference entry, and refuses to overwrite an existing registry) that grants the `rfe_*` tools as `repository.read`. `defaultRfeMcpServerConfig()` in `packages/cli/src/application/code-intelligence/rfe-bridge.ts` is the reference entry. The repository must also be registered in RFE (for example `RFE_DEFAULT_REPO`, which then also needs allowlisting).

   `rfe-mcp` starts `rails-ai-context`, so the entry must allowlist the Ruby gem environment (`GEM_HOME`, `GEM_PATH`, `MY_RUBY_HOME`, `RUBY_VERSION` under rvm). Without it every call ends as `tool_error`. Allowlist `RFE_DB_PATH` and set it outside the project, because `rfe-mcp` otherwise writes its cache to `storage/cache/explorer.db` under the project root. `envAllowlist` takes upper-case names only.

The spec title is the graph query, and `rfe-mcp` derives changed files from `git diff HEAD` plus untracked files. With `failOpen: true` an unavailable server prints `Code intelligence: degraded (<reason>)` and verify continues. With `failOpen: false` it fails verify. `--dry-run` skips collection.

## 3. How a grant is decided

A call runs only if all of these hold, in this order:

- the registry is valid, the server is enabled, and the tool is granted;
- if the capability is not known to be read-only (only `repository.read` and `git.read` run without approval, and any capability added later is gated by default, including `network.access`), the call carries an approval that names the same server and tool, covers these exact arguments (its `inputHash`), has not expired, and has not been spent. An approval is spent when its `started` record is written, which happens before the server is contacted. A call that then fails, even before the tool runs, still spends it, so a retry needs a new approval. Once a server has been contacted, the kit cannot know what it did, so the approver decides again;
- the arguments are within the server's size limit and fit the tool's declared schema;
- a `started` record is written first. If it cannot be written, the call is refused and the server is never contacted.

A granted tool that the server no longer offers ends as `tool_unavailable`, a failure rather than a refusal. A listing that does not hold the protocol's shape — a page whose `tools` is not an array of named tools with an object schema, or one that pages forever — ends as `listing_invalid`. A result whose `content` is not an array (or whose `isError` is not a boolean) ends as `result_malformed`. Both are failures, never read as an empty success. The server's own annotations (`readOnlyHint`, `destructiveHint`) are never used as permission.

Each attempt appends records to `.ai-kit/state/external-mcp/executions.jsonl`, which is gitignored. A record holds identifiers, reason codes and digests. It never holds arguments, output or credentials.

**The only CLI entry point that calls an external tool is the code-intelligence snapshot in `kit feature <ID> verify`** (above), which calls only the granted read-only `rfe_*` tools. Otherwise the broker is reached from code (`callExternalTool` in `packages/cli/src/application/external-mcp`). Exposing it to a host is a separate decision, because it puts external tools in front of an agent.

## 4. GitHub (not yet verified here)

GitHub's own MCP server (`github/github-mcp-server`) is the intended GitHub integration. Its configuration guide documents `GITHUB_READ_ONLY` and `GITHUB_TOOLSETS`. This configuration has **not** been run in this repository, because it needs a token that must come from the host environment and must never be committed:

```json
{
  "command": "docker",
  "args": [
    "run",
    "--rm",
    "-i",
    "-e",
    "GITHUB_PERSONAL_ACCESS_TOKEN",
    "-e",
    "GITHUB_TOOLSETS",
    "-e",
    "GITHUB_READ_ONLY",
    "ghcr.io/github/github-mcp-server"
  ],
  "env": {
    "GITHUB_PERSONAL_ACCESS_TOKEN": "${GITHUB_PERSONAL_ACCESS_TOKEN}",
    "GITHUB_TOOLSETS": "repos,issues,pull_requests,actions",
    "GITHUB_READ_ONLY": "1"
  }
}
```

Set toolsets explicitly. The documentation mixes default lists across versions. Verify the variable names against the release you run before you grant any of its tools.

## Verification

- `pnpm --filter @agentic-sdlc-kit/cli test` runs the broker, policy and registry tests. The broker tests spawn a real stdio fixture server (`packages/cli/src/application/external-mcp/testing/fake-server.mjs`) and cover every refusal and failure path.
- `pnpm run mcp:smoke` starts the pinned filesystem server over the Node fixture and reports what it offers. It fails if the server offers a write-like tool, and then makes one read through the broker. It needs network access for `npx` and is not part of CI.

## Not implemented

These are proposed in ADR-0029 and have no code:

- the `--profile` flag for `kit mcp`;
- Streamable HTTP transport and OAuth;
- progress and cancellation for external calls;
- MCP resources and prompts;
- the server portfolio beyond `kit mcp`: workflow, workspace, verification, intelligence, delivery, security, observability and release servers;
- the Skills extension of SDK v2;
- the run-journal join for external records (needs a run identifier at call time).
