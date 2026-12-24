# Aider host conformance runner

`run.mjs` installs the kit into a clean workspace, then drives the **real Aider CLI**
(`aider --message`, headless) with a deterministic replay of the OpenAI Chat Completions API.
Every verdict is read afterwards from the kit, Aider's output, the replay log and the files on
disk, never from the model's text.

## What is real and what is not

| Part | Real? |
| --- | --- |
| `aider` binary (aider-chat, pinned in CI), `--read` loader | yes |
| Kit CLI, install target, installed `CONVENTIONS.md` | yes (the build under test) |
| Model | **no**: `aider-replay.mjs` replays a fixed script, so the run is deterministic and needs no credentials |

## What it checks

1. `aider --version` reports a parseable version.
2. `kit init` and `kit host install aider` write `CONVENTIONS.md` with `KIT_HOST=aider` and the
   kit's protocol block.
3. A second install changes nothing (no `created`/`updated`/`refused`, file byte-identical).
4. A real headless `aider --read CONVENTIONS.md --message ...` session exits 0 and the replay
   server sees the prompt and the installed protocol block (`KIT_HOST=aider` and the protocol
   marker) in the request messages (level 0: runtime instruction delivery).
5. A baseline session without the install, using the same argv against a workspace with no
   `CONVENTIONS.md`, sees neither marker.

Aider has no kit-installed commands, skills, MCP config or guard hooks, so levels 1-3 are not
verified. No real model has driven this trace.

## Run it

```
pnpm install --frozen-lockfile && pnpm run build
python3 -m venv /tmp/aider-venv
/tmp/aider-venv/bin/pip install "aider-chat==0.86.2"
PATH="/tmp/aider-venv/bin:$PATH" node tooling/host-conformance/aider/run.mjs \
  --kit packages/cli/dist/index.js --aider-version 0.86.2 --out /tmp/aider-conformance
```

Needs Node 22+, Python 3.10-3.12 and git. No API key and no network model. The report is
`report.json` in the `--out` directory.
