# stop-gate

Stop-hook quality gate for the Agentic SDLC Kit (PORT-2 of the
cursor-kit synthesis; ADR-0034).

```bash
/plugin install stop-gate --marketplace shubhamtaywade82/agentic-sdlc-kit
```

## What it does

When Claude finishes responding (the Stop event), this plugin runs the
project's verification commands through `kit stop-gate --stop-hook` and
lets the kit's JSON decide:

- **Checks fail** → the kit emits `{"decision":"block","reason":…}` and
  the model reads the capped failure output (last ~1500 chars per
  check) as its next instruction. The failure output is **digested**:
  a *different* failure is named progress ("keep going"), an identical
  one is named stuck ("try a different approach"), and 3 identical
  failures in a row escalate to "ask a human".
- **Checks pass or the tree is unchanged since the last recorded
  outcome** → the kit prints nothing and the stop stands. The
  tree+commands fingerprint (git HEAD, the content of every changed or
  untracked file, and the exact commands) makes the gate
  skip-if-unchanged, so a stopping agent is never re-nagged about a
  state it already recorded. Git-ignored files are not part of it.
- **Checks already failed when the session started** → reported, not
  blocked. The starting tree is recorded once, when a new session starts
  (`SessionStart`, matcher `startup`), and only that session's stops
  trust it. Resume, clear and compaction record nothing.
- **The kit is missing, the profile is unreadable, or the gate errors**
  → the hook fails OPEN: exit 0, no output, the stop stands. A broken
  gate never holds the session hostage.

The gate runs `test`, `lint`, and `typecheck` from
`.ai-kit/project.yml`; `build` joins the set via `stopGate.build: true`
in the profile.

## Why a classic command hook (not a mod)

The official mods API's `turn.complete` is observe-only — it can show a
transcript line but cannot block the turn or feed the model a follow-up
message. The blocking contract lives on the classic Stop command hook
(`{"decision":"block","reason"}` on stdout with exit 0), so that is what
this plugin registers: `hooks/hooks.json` with a `Stop` entry running
`kit stop-gate --stop-hook` in exec form (command + args array, never
shell text), bounded at 600s. Each event holds matcher groups with
their own `hooks` array: Claude Code ignores any other shape, and
`claude plugin validate` does not report it.

## Architecture

The logic lives in the kit (`packages/core/src/verification/stop-gate.ts`
— the same argv-array, `shell:false`, bounded runner as every other
gate) and is exercised by the kit's own test suites. This plugin ships
only the host wiring: the manifest, the hook declaration, and pure
policy functions over the Stop-hook JSON contract in `policies/`
(unit-tested here, per ADR-0015).

## Honest scope

A stop-gate pass is NOT phase evidence and never gates a feature run —
the phase gates own enforcement. This is the between-phases temporal
coverage the phase gates structurally cannot provide: it runs when the
agent *stops*, not when the agent calls `kit feature … green`. It does
not journal and does not modify run state.
