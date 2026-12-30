# OpenCode host conformance runner

`run.mjs` installs the kit into a clean TypeScript workspace, then drives the **real OpenCode CLI**
(`opencode run`, headless) through a controlled bug fix and a set of denied operations. Every verdict
is read afterwards from the kit (`kit next --json`, `kit journal --verify`, `kit review verdict`) and
from the filesystem, never from the agent's own text.

## What is real and what is not

| Part                                                                             | Real?                                                           |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| OpenCode binary, plugin loader, tool execution, permissions                      | yes (`opencode-ai`, pinned in CI)                               |
| Files written by `kit host install opencode` (commands, MCP entry, guard plugin) | yes                                                             |
| Kit CLI, MCP server, gates, journal, review                                      | yes (the build under test)                                      |
| Model                                                                            | **no**: `scripted-model.mjs` replays a fixed list of tool calls |

So a pass shows the host and the kit behave correctly for this trace. It says nothing about how well
a real model follows the procedure, and it does not by itself raise a level in
`docs/architecture/HOST_CONFORMANCE.md`.

## What it checks

1. Install into a clean workspace; a second install changes nothing; the guard plugin is written.
2. OpenCode resolves the kit commands and the kit MCP server, and the server connects.
3. Denied operations, each refused by the real host with a structured entry in
   `.ai-kit/reports/host-denials.jsonl`: a write into `.ai-kit/state`, a shell redirect into it,
   `kit accept-changes` from Bash, a write to `opencode.json`, deleting the guard plugin.
4. Golden task `BUG-001` across four OpenCode sessions: spec and plan, the human clarification gate
   (the agent's own answers are refused), Red as an assertion, Green, Refactor, a refused write to the
   locked spec, the MCP `kit_accept_changes` attempt (returns needs-human), a separate review session,
   and finalisation through the completion gate with review required. The agent runs plain `kit`
   with no `KIT_HOST` prefix: the guard plugin declares the host for its shells, and the journal's
   actor must say `opencode`.

## Run it

```
pnpm install --frozen-lockfile && pnpm run build
npm install -g opencode-ai@1.19.6
node tooling/host-conformance/opencode/run.mjs --kit packages/cli/dist/index.js --out /tmp/oc-conformance
```

Needs Node 22+, npm and git. No API key and no network model. The report is `report.json` in the
`--out` directory, with each session's script, model log and OpenCode log beside it.

Notes found while building it: OpenCode resolves its project from `$PWD`, so the runner always passes
`--dir` and the real working directory; OpenCode refuses writes outside the project directory when
headless, so scratch files live in a git-ignored `.scratch/` inside the workspace; OpenCode adds a
`$schema` key to `opencode.json` on its first start.

## OpenCode 2.x

This runner drives 1.x only, so CI covers 1.x and 2.x is checked by hand. As of 2026-12-30 npm
publishes 2.x as `@opencode/cli` (version 2.7.0 latest, 2.6.4 checked here); `opencode-ai` stops at
1.19.6. What was run on 2.6.4 by hand: the guard plugin and `KIT_HOST` against the same scripted
model, and one scripted turn in the runner's workspace, whose log says
`message="mcp connected" server=kit tools=40` about three seconds after start (a turn that ends
sooner exits before the line is written). Not run on 2.x: the kit commands and the golden task.

What stops the runner on 2.6.4:

- `opencode run` has neither `--dir` nor `--command` (`opencode run --help` on 2.6.4 lists
  neither). The runner passes `--dir` on every run and `--command` for the kit commands:
  "Unrecognized flag: --dir", "Unrecognized flag: --command".
- Without `--standalone` the CLI talks to a background service (`opencode serve --service`) that
  listens on one port. With its own `HOME`, as the runner sets it, a CLI on a machine that already
  runs that service exits 1 with "Managed service port … is already in use".
- `opencode debug config --standalone` prints a list of config documents, not one resolved object,
  so `host.loads-commands` and `host.loads-kit-mcp` find nothing to read.
- `opencode mcp list --standalone` printed "No MCP servers configured" with the kit entry in the
  project file and in the global file, under `mcp.servers` and under the older flat `mcp.kit` alike,
  although the run log shows the server connected. The command may simply ask before the
  three-second connect (not tested), so `host.kit-mcp-connected` needs another probe; that log
  line is one candidate.
- The tool list of the first request names `shell` where 1.x says `bash`, and lists no kit tool
  (the kit server connected about three seconds after start, near the end of that run). It also
  has an `execute` tool that was not examined. The replay scripts need a 2.x form.

A 2.x job needs a branch in the driver for these before it can go into CI.
