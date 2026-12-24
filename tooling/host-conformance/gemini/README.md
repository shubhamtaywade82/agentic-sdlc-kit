# Gemini CLI host conformance runner

`run.mjs` installs the kit into a clean workspace, then drives the **real Gemini CLI**
(`gemini -p`, headless) with a deterministic replay of the Gemini API. Every verdict is read
afterwards from the kit, the CLI's JSON result, the replay log and the files on disk, never
from the model's text.

## What is real and what is not

| Part                                                                     | Real?                                                                                                                                         |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Gemini CLI binary, configuration loader, `GEMINI.md` loading, MCP client | yes (`@google/gemini-cli`, pinned in CI)                                                                                                      |
| Kit CLI, install targets, managed instruction block, kit MCP server      | yes (the build under test)                                                                                                                    |
| Model                                                                    | **no**: `gemini-replay.mjs` replays a fixed script and a fixed router classifier answer, so the run is deterministic and needs no credentials |

## What it checks

1. `gemini --version` reports a parseable version.
2. `kit init` and `kit host install gemini` (default user scope) write `~/.gemini/GEMINI.md` with
   the kit's protocol block and merge `mcpServers.kit` into `~/.gemini/settings.json` without
   losing existing auth, folder-trust or checkpoint settings.
3. A second install changes nothing (no `created`/`updated`/`refused`, settings byte-identical).
4. A real headless `gemini -p` session exits 0 and the replay server sees the installed
   instructions in the model's request (`KIT_HOST=gemini`, "All code changes go through the
   agentic-sdlc-kit") and the kit MCP tools among the advertised function declarations.
5. The scripted `mcp_kit_kit_work_route` call goes through the kit MCP server and its route
   answer names the governed `fix` run.
6. A baseline session without the install does not see the kit markers or any kit MCP tools.

Gemini CLI gets no kit-installed commands or skills from `kit host install gemini`, so level 1
is not claimed, and no kit hook or guard is installed, so level 3 is not claimed. No real model
has driven this trace.

## Run it

```
pnpm install --frozen-lockfile && pnpm run build
npm install -g @google/gemini-cli@0.45.2
node tooling/host-conformance/gemini/run.mjs --kit packages/cli/dist/index.js --out /tmp/gemini-conformance
```

Needs Node 22+, npm and git. No API key and no network model. The report is `report.json` in the
`--out` directory.
