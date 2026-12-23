# Codex host conformance runner

`run.mjs` installs the kit into a clean workspace, then drives the **real Codex CLI**
(`codex exec`, headless) with a deterministic replay of the OpenAI Responses API. Every verdict
is read afterwards from the kit and the replay log, never from the model's text.

## What is real and what is not

| Part | Real? |
| --- | --- |
| Codex binary, configuration loader, AGENTS.md loading | yes (`@openai/codex`, pinned in CI) |
| Kit CLI, install targets, managed instruction block | yes (the build under test) |
| Model | **no**: `responses-replay.mjs` replays a fixed reply, so the run is deterministic and needs no credentials |

## What it checks

1. `codex --version` reports a parseable version.
2. `kit init` and `kit host install codex` (default user scope) write `~/.codex/AGENTS.md` with the kit's protocol block.
3. A second install changes nothing.
4. A real `codex exec` session exits 0 and the replay server sees the installed instructions in the model's developer prompt (`KIT_HOST=codex`, "All code changes go through the agentic-sdlc-kit").
5. A session without the install does not see those markers.

Codex has no kit-installed commands, skills, MCP server or guard hooks, so this is level 0 evidence
only. No real model has driven this trace.

## Run it

```
pnpm install --frozen-lockfile && pnpm run build
npm install -g @openai/codex@0.175.0
node tooling/host-conformance/codex/run.mjs --kit packages/cli/dist/index.js --out /tmp/codex-conformance
```

Needs Node 22+, npm and git. No API key and no network model. The report is `report.json` in the
`--out` directory.
