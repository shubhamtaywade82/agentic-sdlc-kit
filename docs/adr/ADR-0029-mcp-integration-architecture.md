# ADR-0029: MCP integration architecture — SDK v2, the external-tool broker, and the server ecosystem

Status: Accepted (2026-12-08, by the maintainer). Implemented: the SDK v2 migration, the kit's MCP server on `serveStdio`, the tool registry, and the external-tool client and broker (`packages/cli/src/application/external-mcp/`). Not implemented: every server in the ecosystem portfolio below, the profile flag, Streamable HTTP, OAuth, resources and prompts. The items under "Not implemented" remain open and are not accepted as delivered.
Date: 2026-12-02
Related ADRs: ADR-0019 (hybrid execution), ADR-0020 (agent capability and permission boundary), ADR-0021 (run journal), ADR-0022 (test-strength evidence), ADR-0024 (local runtime; amended by this record), ADR-0028 (continuous improvement)

## Context

The kit serves eleven typed tools over MCP (`kit mcp`). Before this record, the README, the `kit mcp` help, and ADR-0024 said there were three. The registry has always had eleven. The server ran on the v1 SDK (`@modelcontextprotocol/sdk` 1.x), and the kit had no MCP client, so it could not use a tool that another server provides.

Three questions follow: which SDK, how the kit consumes external servers without giving them an alternative route around its workflow, and which servers the kit should build itself.

## Decision 1 — The SDK is v2, pinned, and the only MCP dependency

- `packages/cli` depends on `@modelcontextprotocol/client` and `@modelcontextprotocol/server`, both at `2.4.0` (exact). `@modelcontextprotocol/sdk` is removed. The versions were checked against the npm registry on 2026-12-02: both packages' latest release is 2.4.0.
- `packages/core` and `packages/contracts` do not import the SDK. The MCP protocol is confined to `packages/cli/src/application/`, which is the adapter boundary.
- The kit's own server is served with `serveStdio(factory)`. `serveStdio` installs its own `onclose` on the transport, so the CLI chains its close hook after it. The process stays alive for as long as stdin is open.
- Protocol negotiation is per configured server. The default is `legacy`. `auto` starts an extra short-lived probe process over stdio, so it is opt-in.

## Decision 2 — One tool registry, and the docs are tested against it

- `AGENT_TOOL_NAMES` in contracts is the list of tool names. The server registers `TOOLS`, and a test holds `TOOLS` equal to `AGENT_TOOL_NAMES`.
- A second test requires the README's MCP section to name every tool. The inconsistency found in this review would have failed that test.
- No tool is added or changed in this record. Existing tool contracts and dispatch behaviour are unchanged.

## Decision 3 — External servers are consumed only through the broker

The broker (`tool-broker.ts`) is the only path by which the kit calls an external MCP tool. It runs these checks in order, and a call that fails one of them does not contact the server:

1. The registry (`.ai-kit/mcp-servers.json`) is valid. Without this, a partly read file could drop a restriction. A missing file means no servers.
2. The server is configured and enabled, and the tool is granted by the project. A grant is the only authority. A server's `readOnlyHint` or `destructiveHint` is never read as permission. Discovering a tool never grants a call.
3. Every capability except `repository.read` and `git.read` needs an approval for that call. `network.access` is gated too, because a network tool can post as easily as read, and ADR-0020 gives network tools no allowing rule by default. The gate is default-deny: a capability added to the contract later needs an approval until someone classifies it, and a test fails until that classification is made. The approval names the server and the tool, carries the digest of the exact arguments it covers, and has an expiry. It is spent when its `started` record is written, which is before the server is contacted, so one approval authorises one call. A call that then fails, even before the tool runs, still spends it. The spend check and the `started` write run under a ledger lock: a directory created with `mkdir` under `.ai-kit/state/external-mcp/`, so it excludes other kit processes on the same checkout. A lock older than 30 seconds is reclaimed, and a call that waits five seconds is refused with `ledger_locked`. The ledger is read in full on each call. Outcome records are appended without the lock. They do not decide spend, so a concurrent outcome append cannot spend or unspend an approval. Each record is one append. Two processes appending 400 records each to one ledger on a local filesystem produced 800 parseable lines. On network filesystems that guarantee may not hold, and a torn line would make the spend scan refuse state-changing calls until it is repaired. That is an availability risk, not a double spend. An approval that fails its schema is refused as `approval_invalid`, which is not the same as no approval being given. A grant that is absent, or a disabled server, is decided before the lock, so a broken ledger cannot hide the real cause.
4. The arguments are an object within the server's byte limit.
5. A `started` record is appended. Only after that write does the broker start the server. If the write fails, the call is refused and the server is never contacted.
6. The server is started with a sanitized environment, and its stderr is discarded. The tool is confirmed in the server's own list, its arguments are checked against its declared schema, and it is called with a timeout.
7. The result is bounded. A result over the limit is refused whole, never truncated, because a cut-off result looks complete. Only text blocks are returned. Tool-level errors are reported as `failed` without their text.
8. An outcome record is appended with the same `executionId`.

Every attempt writes at least one record. An unknown server is the only refusal with no record, because nothing can be attributed to it.

### Environment isolation

The child receives the SDK's default environment (`HOME`, `PATH`, `SHELL`, `TERM`) and only the variables named in the server's `envAllowlist`. `PATH` is included by default, which is how bare-name commands such as `npx` are found. Names must be upper-case. Verification in this review found that `npx`-launched servers hang without the sandbox's network variables. Those are therefore allowlisted by name (`HTTPS_PROXY`, `NO_PROXY`, `NODE_EXTRA_CA_CERTS`, `NPM_CONFIG_USERCONFIG`). Nothing else from the environment is passed.

### Records

Records are JSON lines in `.ai-kit/state/external-mcp/executions.jsonl`, which is gitignored. Each record holds identifiers, the server and tool names, the granted capability, reason codes, durations, and SHA-256 digests of the server's configuration entry (`policyHash`), of the arguments (`inputHash`), of the approval that authorised the call (`approvalDigest`), and of the output (`outputHash`). A record never holds arguments, output, environment values, or error text.

The run journal (ADR-0021) is a hash chain per feature run. An external call made outside a run has no run to join, so it cannot go in that chain. Joining external records to the run journal is a later step (MCP-06 in the original plan) and needs a run identifier at call time.

## Decision 4 — The ecosystem is a portfolio of capabilities, not 17 packages

The proposed portfolio is accepted as a direction, not as a plan to build in this record. Its principles are:

- Each server owns one engineering responsibility. Servers are adapters over existing application services. The kit's own logic is not reimplemented in an MCP server.
- Existing tools are extended before new servers are added. The eleven kit tools already cover much of the architecture and context portfolio.
- Servers are grouped into profiles and selected per host. A separate process is justified only by a different credential, trust boundary, runtime, or lifecycle.
- Stack-specific behaviour (Rails, TypeScript, React) lives behind shared engineering servers, activated by `.ai-kit/project.yml`. There is no process per framework.

### Waves

| Wave                         | Servers                                                                           | Status                                                                                                                                             |
| ---------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 — Execution foundation     | Workflow & agent control; workspace & worktrees; verification & test intelligence | Not started. `workspace.ts` already creates `.ai-kit/worktrees/<runId>` on `kit/<runId>` and `AgentGateway` exists, so those are reuse candidates. |
| 2 — Engineering intelligence | Repository intelligence; architecture; security & supply chain                    | Not started                                                                                                                                        |
| 3 — External delivery        | Issue tracker (GitHub, GitLab, Jira); CI/CD intelligence                          | Not started. Each provider needs its own credential decision.                                                                                      |
| 4 — Operational intelligence | Observability & audit; continuous improvement; skills                             | Not started. ADR-0028 defines the improvement engine that a server would expose.                                                                   |
| 5 — Ecosystem                | Release; stack adapters; MCP registry; infrastructure                             | Not started                                                                                                                                        |

Wave 1 is the next milestone, and each of its servers gets its own decision record before code.

### Non-negotiable rules for every server

1. No duplicated business logic. A server is an adapter over application services.
2. One policy authority: the canonical policy of ADR-0020, through the broker.
3. Discovering a tool never authorises calling it.
4. External tools cannot write or fabricate TDD evidence.
5. Every autonomous execution uses its assigned workspace.
6. Timeouts, response limits, process limits and concurrency limits are mandatory.
7. Secrets and private repository contents never appear in external telemetry.
8. Destructive operations, merges, publishing and deployments need human approval.
9. No server is an unrestricted shell proxy.
10. Every relevant external call has a structured record. The journal and verification evidence keep their authority.

Enforced today for the external client: rule 2 for external tools (the broker is the only path, though it uses the capability taxonomy rather than the full ADR-0020 policy snapshot), rule 3, rule 6 for timeouts and response size only, and rule 10 for external calls. Not enforced: rule 5, because the broker does not use a workspace; and the process and concurrency limits of rule 6, because each call starts one process and no limit caps how many run at once. Rules 1, 4, 7, 8 and 9 bind the servers that do not exist yet.

## Consequences

- The kit now depends on the v2 SDK, whose stdio and client APIs are the ones in this record. A future upgrade is a change to this record.
- The reference filesystem server declares `node >=24`. It runs on Node 22 with an npm warning. The kit's own CI runs on Node 22 and 24.
- External servers can be used only after a project names them and their grants. Nothing is discovered, installed, or started automatically.
- `kit mcp --profile` is not implemented. The `kit mcp servers` subcommand lists the registry without starting any server.

## Verification

- Broker and policy tests run the external client against a real stdio server in a child process. They cover each refusal and each failure path in the broker's order.
- The four original MCP server tests and the dispatcher tests pass on the v2 SDK over the in-memory transport. Two registry tests were added: one holds the registered tools equal to the contract names, and one holds the README equal to them.
- `pnpm run mcp:smoke` starts the pinned `@modelcontextprotocol/server-filesystem@2.4.1` with `--read-only` over the Node fixture. It offers ten tools, none of them write-like, and a broker read of `list_directory` succeeds and is recorded. This check needs network access and is not part of CI.
