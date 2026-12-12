# Live acceptance: the pane in Claude Code

Scripts that drive the pane in a real Claude Code session, for the acceptance
steps the unit tests cannot reach: rendering, keys, focus, reload, the kit
failing, and the live run. Nothing here is part of `pnpm run verify`.

Requires: `pnpm run build` (the harness runs the built CLI), `tmux`, and Claude
Code (recorded against 2.1.346).

## Procedure

1. Build a fixture repository with one feature run in progress (TASK-001 has
   passed its red step; the next required action is `task.green`):

       node scripts/acceptance/sdlc-dashboard/make-fixture.mjs <dir>

   The specification and plan are committed under `fixture/`. The script runs
   `kit feature FEATURE-001 start` and `red` through the built CLI, so the harness
   imports nothing from the packages.

2. Link the shim as `kit` on a private directory, and set its mode file:

       mkdir -p <bin> && ln -sf "$PWD/scripts/acceptance/sdlc-dashboard/kit-shim.sh" <bin>/kit
       echo good > <mode-file>

   Modes: `good` (the real CLI), `exit` (exit 3), `badjson` (non-JSON output),
   `badsnap` (JSON that is not a v2 snapshot). The mode is read on every call,
   so a running session switches modes without a restart.

3. Start Claude Code inside the fixture, in tmux, with the shim first on PATH:

       env PATH=<bin>:$PATH KIT_SHIM_MODE_FILE=<mode-file> \
         claude --plugin-dir plugins/sdlc-dashboard --allowedTools 'Bash(kit:*)'

   Accept the workspace trust prompt once.

4. In the session run `/sdlc-dashboard`. The pane takes keys only once it holds
   focus: press ctrl+x then Tab. Then `1`–`5` switch tabs, `r` refreshes,
   PageDown scrolls a tab that is taller than the pane, and Escape closes it.

5. Advance the run from another shell, and watch the pane follow it:

       node scripts/acceptance/sdlc-dashboard/step.mjs <dir> green
       node scripts/acceptance/sdlc-dashboard/step.mjs <dir> refactor
       node scripts/acceptance/sdlc-dashboard/step.mjs <dir> finalize

   Run `kit` from the fixture directory: the kit reads the repository it is
   started in.

## What the capture shows

The pane is read-only: every value comes from `kit dashboard snapshot --json`.
A failed read drops the previous values and shows the reason on the banner, so
no earlier value stays on screen as if it were current.

## Results recorded (Claude Code 2.1.346)

- Layouts: 150, 100 and 72 columns. Where the pane is drawn under the transcript,
  its sections scroll in one region while the tabs and Refresh stay put.
- Keys: `1`-`5` switch tabs, `r` refreshes, Escape closes, and reopening with the
  command redraws the current state.
- Failure modes: `exit`, `badjson` and `badsnap` each show `UNAVAILABLE` with the
  reason and no earlier value; `good` recovers.
- Kit missing from PATH: `UNAVAILABLE: kit is not runnable ... ENOENT`, with
  `Live: off (run state unknown)`.
- Live run: the Overview followed `step green` within a few seconds.
- Bounded polling: after 150 polls the line reads `paused`. A tool call that runs
  `kit` refreshes the pane without resuming; `r` resumes with a new budget.
- Timers: no `kit` process starts while the pane is closed, after `/exit`, or
  after the Claude process is killed with SIGKILL, and none is left running.
- Stale evidence: adding a planned file marks the checks `STALE`; removing it
  returns them to `fresh`.
- Session restart: the relaunched session reads the persisted run state.
- Completed run: the Live line reads `off (no run in progress)`, with no polling.
