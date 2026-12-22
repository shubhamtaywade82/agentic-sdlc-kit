# ADR-0034: Stop-Hook Quality Gate

Status: accepted (2026-12-11)

## Context

The kit's verification is phase-bound: `runTddPhase` runs the task's
command exactly when the agent asks for a phase transition, and
`kit verify` runs when invoked. Nothing runs *between* those moments —
so an agent can stop mid-feature with tests failing, and nothing in the
kit says so until the next explicit gate call. The cursor-sdlc-kit
synthesis (deep-audit §8, PORT-2) named this the one capability the
Claude integration structurally lacked: *intervene when the agent stops*.

Two host facts shaped the design. First, the official Claude Code mods
API's `turn.complete` is observe-only — it can render a transcript line
but has no documented return shape that blocks the turn or injects a
follow-up message. Second, the classic `Stop` command hook has exactly
that contract: exit 0 with `{"decision":"block","reason":…}` on stdout
continues the conversation and the model reads the reason; no output
means the stop stands.

## Decision

1. **The engine lives in core, not the plugin.**
   `packages/core/src/verification/stop-gate.ts` runs the profile's
   `test`, `lint`, and `typecheck` commands (build opt-in via the
   profile's `stopGate.build`) through the same argv-array,
   `shell:false`, bounded runner as every other gate, and owns:
   - the **tree+commands fingerprint** — git HEAD + every changed or
     untracked path from `status --porcelain -uall` with a hash of its
     content (minus the kit's own state root, which would otherwise
     re-arm the gate with every record it writes) + the exact commands;
     `null` outside a git repo or on an unreadable file means *never
     skip* (the fail-safe direction). Git-ignored files are not part of
     it;
   - **skip-if-unchanged**: an unchanged fingerprint with a recorded
     outcome produces no feedback — a stopping agent is not re-nagged
     about a state it already recorded;
   - **progress digests**: per-check SHA-256 of the capped output;
     identical failing digests are `stuck` ("try a different
     approach", escalating to "ask a human" after 3), different digests
     are `progress`, a pass-then-fail is `regressed`;
   - the **feedback message**: verdict line + progress note + the last
     ~1500 chars per failing check, naming each failing command's argv;
   - the **attempt record** at `<state-root>/state/stop-gate.json`
     (atomic write, same conventions as `last-verify.json`).

2. **`kit stop-gate [--stop-hook] [--json]`** is the only surface the
   host needs. Hook mode always exits 0 and speaks the Stop contract:
   the block JSON while checks fail, silence otherwise. A missing
   profile, an unreadable profile, or an engine error fails OPEN in
   hook mode — a broken gate never holds the session hostage. Report
   mode (default) prints the verdict and exits 1 on failure.

3. **`plugins/stop-gate` ships the host wiring only**: a classic
   `Stop` command hook (`hooks/hooks.json`, exec form: `kit` +
   `['stop-gate', '--stop-hook']`, 600s bound) and pure policy functions
   over the Stop-hook JSON in `policies/` (ADR-0015's policies/hooks
   split). No register.ts: the mods API cannot block.

4. **Honest scope**: a stop-gate pass is NOT phase evidence, never
   gates a feature run, and never journals or mutates run state. The
   phase gates own enforcement; this gate owns the temporal gap between
   them. The kit already refuses to count it: `runCommand` evidence
   flows only through the workflow's own record path.

## Consequences

- Stopping with red tests now continues the work with the actual
  failure text in context — the cursor-kit feedback loop, on the kit's
  tamper-evident substrate, with no new trust surface (the record is
  local, unkeyed, and advisory; forging it gains nothing but nagging).
- The gate costs one bounded run of test/lint/typecheck per stop; the
  fingerprint keeps identical stops cheap (silent skip).
- Hosts other than Claude Code get the same engine via `kit stop-gate`
  whenever they gain a stop event; nothing in core is Claude-specific.
- The mods `turn.complete` event stays untouched for telemetry
  (run-observer); if Claude ever documents a blocking return shape
  there, the plugin can migrate to it without touching core.

## Amendment (2026-12-22)

The fingerprint hashed `status --porcelain` only, so a second edit to an
already-modified file left it unchanged; with ADR-0052's session baseline
that let a broken change pass the stop. It now follows file content. A
failure identical to the previous one still counts as `stuck` when the tree
changed, so the ask-a-human escalation does not reset with every edit.
