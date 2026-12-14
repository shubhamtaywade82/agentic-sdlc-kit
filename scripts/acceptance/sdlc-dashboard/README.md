# Live acceptance: the pane in Claude Code

Scripts that drive the pane in a real Claude Code session, for the acceptance
steps the unit tests cannot reach: rendering, keys, focus, reload, the kit
failing, and the live run. Nothing here is part of `pnpm run verify`.

Requires: `pnpm run build` (the harness runs the built CLI), `tmux`, and Claude
Code (recorded against 2.1.346).

## Procedure

1. Build a fixture repository. It holds the specification, the plan, the project
   profile and the check, and stops at the clarification gate:

       node scripts/acceptance/sdlc-dashboard/make-fixture.mjs <dir>

   The kit refuses `feature start` until a person answers the feature's blocking
   questions. The script never starts the run and never answers, exempts or
   fabricates those answers. So the pane shows the repository with no run in
   progress.

2. Link the shim as `kit` on a private directory, and set its mode file:

       mkdir -p <bin> && ln -sf "$PWD/scripts/acceptance/sdlc-dashboard/kit-shim.sh" <bin>/kit
       echo good > <mode-file>

   Modes: `good` (the real CLI), `exit` (exit 3), `badjson` (non-JSON output),
   `badsnap` (JSON that is not a v2 snapshot). The mode is read on every call,
   so a running session switches modes without a restart.

3. Start Claude Code inside the fixture, in tmux, with the shim first on PATH:

       env PATH=<bin>:$PATH KIT_SHIM_MODE_FILE=<mode-file> \
         claude --plugin-dir plugins/sdlc-dashboard --allowedTools 'Bash(kit:*)'

   Accept the workspace trust prompt once. It defaults to "No, exit": send Down,
   then Enter, to choose "Yes, I trust this folder".

4. In the session run `/sdlc-dashboard`. The pane takes keys only once it holds
   focus: press ctrl+x then Tab. Then `1`–`7` switch tabs, `r` refreshes,
   PageDown scrolls a tab that is taller than the pane, and Escape closes it.

5. Populated run (a person only). A person answers the gate's questions in a
   plain terminal, not through this harness, then starts the run:

       cd <dir>
       kit elicit FEATURE-001
       kit feature FEATURE-001 start
       kit feature FEATURE-001 red TASK-001

   Then advance it from another shell, and watch the pane follow it:

       node scripts/acceptance/sdlc-dashboard/step.mjs <dir> green
       node scripts/acceptance/sdlc-dashboard/step.mjs <dir> refactor
       node scripts/acceptance/sdlc-dashboard/step.mjs <dir> finalize

   Run `kit` from the fixture directory: the kit reads the repository it is
   started in.

## What the capture shows

The pane is read-only: every value comes from `kit dashboard snapshot --json`.
A failed read drops the previous values and shows the reason on the banner, so
no earlier value stays on screen as if it were current.

## Results recorded on a populated run

These were recorded earlier, on a run in progress, with Claude Code 2.1.346 and
the tabs `1`–`5` (Metrics and Delivery were not yet on the tab bar). The fixture
cannot reach that state without a person answering the gate, so they are not
re-run here.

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

## Re-checked on the current code (no run in progress)

Claude Code 2.1.346, against a fixture built by `make-fixture.mjs` and stopped at
the clarification gate.

- Layouts: 200, 100 and 72 columns. The tab bar wraps after five tabs: `1`–`5` on
  one row, `6`–`7` on the next. The single-row bar clipped the Delivery label at
  72 columns; the wrap fixed it. Sections scroll in one region with `↓ n more`.
- Keys: `1`–`7` switch to each tab, `r` refreshes, Escape closes, and reopening
  with the command redraws the current state and the last tab.
- No run: the Live line reads `off (no run in progress)`. Workflow and Tasks read
  `no feature run selected`. Metrics reads zeros, since the snapshot was read and
  holds no records. Delivery reads the repository, `no feature run in this
  repository`, and four `UNAVAILABLE` lines for what the kit does not record.
- Failure modes: `exit`, `badjson` and `badsnap` each show `snapshot UNAVAILABLE`
  with the kit's reason and no earlier value; `good` recovers on `r`.
- Kit missing from PATH: `UNAVAILABLE: kit is not runnable … ENOENT`, with
  `Live: off (run state unknown)`.
- Timers: no `kit` process runs while the pane is closed (checked after Escape),
  and none is left after `/exit`.

Not re-checked here: the populated-run results above (live run, bounded polling,
stale evidence, session restart, completed run). They need a person to answer the
gate first.
