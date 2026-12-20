# session-brief

Session-start context injection for the Agentic SDLC Kit (PORT-12 of
the cursor-kit synthesis; ADR-0035).

```bash
/plugin install session-brief --marketplace shubhamtaywade82/agentic-sdlc-kit
```

## What it does

When a session starts (the SessionStart event), this plugin runs
`kit context --session` and lets its stdout become the model's opening
context — per the official Claude Code hooks contract, plain stdout on
SessionStart is injected as context (unlike Stop, where plain text is
ignored). The brief tells the session, before its first prompt, what
the kit already knows:

- **Active feature runs** with their next invocations (`kit next`
  protocol answers, ADR-0021), blocking questions waiting on a human,
  recovery feedback from the last rejected attempt, and advisory
  lessons for the task's planned files.
- **The last `kit verify`** status.
- **The stop-gate record** (PORT-2): whether the last stop left checks
  failing and how many attempts that makes.

## Work routing on every prompt (ADR-0052)

On `UserPromptSubmit` the plugin runs `kit work route --hook`. The Kit classifies the prompt —
explore, explain, research, spike, POC, design, feature, extending existing work, fix, debug,
refactor, optimize, upgrade, docs, review, CI, release, incident and more — and the brief it
prints is added as context next to the prompt: the work kind, how to verify it, the recipe, the
installed pack skills and Kit tools that apply, and what is unavailable. Slash commands are not
routed. The brief is advice: it authorizes nothing, and a missing kit or any error adds nothing.

## Honest scope

- **Advisory only**: the brief is derived, read-only state. It never
  authorizes anything — `nextInvocation` is the same answer `kit next`
  gives on demand.
- **Fail-soft by section**: a corrupted run state or unreadable record
  degrades to a note in the brief, never a failed session start; a
  missing kit or a non-zero exit injects nothing at all.
- **Bounded twice**: core caps the rendered brief (4000 chars) and the
  hook-side sanitizer caps it again independently.
- **Tuning-due nudges are NOT fabricated**: the cursor kit injected
  them; this kit's guarded self-tuning loop (PORT-7) has not landed,
  and nothing stands in their place.

## Why a classic command hook (not a mod)

The mods API's `session.start` is observe-only — it cannot inject
model context. The context-injection contract lives on the classic
SessionStart command hook, so that is what this plugin registers:
`hooks/hooks.json` with a `SessionStart` entry running
`kit context --session` in exec form (command + args array, never
shell text), bounded at 60s.

## Architecture

The logic lives in the kit
(`packages/core/src/context/session-brief.ts` — composed from
`listFeatureRunStates`/`computeNextAction`, `readLastVerify`, and the
PORT-2 stop-gate record) and is exercised by the kit's own test
suites. This plugin ships only the host wiring: the manifest, the hook
declaration, and pure policy functions over the SessionStart-hook
contract in `policies/` (unit-tested here, per ADR-0015).
