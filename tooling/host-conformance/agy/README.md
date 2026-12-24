# Antigravity CLI host conformance runner

`run.mjs` installs the kit into a clean workspace, then drives the **real Antigravity CLI**
(`agy --print`, headless) with a deterministic replay of its Gemini-format model gateway. Every
verdict is read afterwards from the kit, agy's JSON result, the replay log and the files on
disk, never from the model's text.

## What is real and what is not

| Part                                                             | Real?                                                                                                 |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `agy` binary, skill catalog loader, MCP client/server connection | yes (`agy`, pinned in CI)                                                                             |
| Kit CLI, install targets, installed `SKILL.md`, kit MCP server   | yes (the build under test)                                                                            |
| Model                                                            | **no**: `agy-replay.mjs` replays a fixed script, so the run is deterministic and needs no credentials |

## What it checks

1. `agy --version` reports a parseable version.
2. `kit init` and `kit host install agy` (default user scope) write
   `~/.gemini/skills/agentic-sdlc-kit/SKILL.md` with the kit's protocol block and merge
   `mcpServers.kit` into `~/.gemini/antigravity-cli/mcp_config.json` and
   `~/.gemini/config/mcp_config.json`.
3. A second install changes nothing (no `created`/`updated`/`refused`, files byte-identical).
4. A real headless `agy --print` session exits 0 and the replay server sees the installed skill
   in agy's `Available skills` catalog in the model's system instruction (level 1); a scripted
   `read_file` of the advertised skill path returns `KIT_HOST=agy` and the protocol marker.
5. The kit MCP server connects, its lazy tool schemas are written under
   `~/.gemini/antigravity-cli/mcp/kit/`, and a scripted `call_mcp_tool` call to
   `kit_work_route` returns the governed `fix` route (level 2).
6. A baseline session without the install does not see the skill catalog entry or any kit MCP
   schema files.

agy gets no kit-installed slash commands and no kit hook or guard surface, so level 3 is not
claimed. No real model has driven this trace.

## Run it

```
pnpm install --frozen-lockfile && pnpm run build
curl -fsSL https://antigravity.google/cli/install.sh | bash
node tooling/host-conformance/agy/run.mjs --kit packages/cli/dist/index.js --agy-version 1.6.3 --out /tmp/agy-conformance
```

Needs Node 22+, curl and git. No API key and no network model. The report is `report.json` in
the `--out` directory.

Notes found while building it: agy migrates `~/.gemini/antigravity-cli/mcp_config.json` to
`~/.gemini/config/mcp_config.json` on start (leaving a symlink); kit writes both, so either path
works. agy exposes kit MCP tools lazily through one `call_mcp_tool` meta-tool and writes each
kit tool's schema under `~/.gemini/antigravity-cli/mcp/kit/` after connecting.
