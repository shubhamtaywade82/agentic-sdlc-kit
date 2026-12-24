# sdlc-dashboard

A native Claude Code pane (`/sdlc-dashboard`) that shows the SDLC state of the
current repository: its feature runs, their tasks, checks, checkpoint, journal,
review runs, this session's subagents, and the metrics and delivery hand-off
across them.

The pane reads only the kit's read-only snapshot (`kit dashboard snapshot --json`,
schema v2). It never reads kit state files and never derives SDLC state itself.

## Command

`/sdlc-dashboard` is the only command. There is no alias.

## Tabs and keys

| Key | Tab | Shows |
| --- | --- | --- |
| 1 | Overview | repository (root, branch, HEAD), selected run, required action and next invocation, task progress |
| 2 | Workflow | lifecycle stage placed from the required action; review stages are named as outside this view |
| 3 | Tasks | counts, and the plan's dependency graph with each task's state; the task the run waits on is marked ▶ and drawn bold |
| 4 | Evidence | every recorded check (verdict, exit, gate, freshness, evidence reference, fingerprint), checkpoint sync, journal chain, review runs |
| 5 | Activity | event feed (last 20 journal events, identity only), governance events, this session's subagents, and the sources the kit does not have |
| 6 | Metrics | totals across every feature run: runs by status, tasks by state, checks by verdict and freshness, journal anchors, review runs by stage and open severity |
| 7 | Delivery | repository state, each run's action, checkpoint sync, journal anchor and waiting question, review runs, and what the kit does not record |
| r | — | refresh now; also resumes a paused live refresh |

A value the kit or the engine could not supply is never filled in. It reads
`UNKNOWN` (not read or not recorded), `UNAVAILABLE` (the source failed or is not
configured, with its reason) or `PARTIAL`. A count the kit could not determine
shows `UNKNOWN`, never zero.

## Live refresh

- While the pane is open it refreshes after each turn, after each `kit` Bash
  or Monitor command, and after each subagent call. A Monitor call returns once
  its command starts, so the next turn or poll shows the command's final state.
- While a feature run is in progress it also polls the kit every 2 s, for at most
  150 polls (about 5 minutes). When the budget is spent the pane pauses and says
  so; press `r` to resume.
- Polling stops when no run is in progress, when the pane closes, when the
  session ends, and when the plugin is unloaded. A timer left armed by a reloaded
  module cancels itself at its next tick.
- A failed read drops the last snapshot, so the pane shows the error and never
  shows earlier values as current. A failed read during a run keeps polling; it
  never reports the run as finished.
- The live line says why polling is off: `Live: off (no run in progress)`,
  `Live: off (run state unknown)` when the snapshot could not be read, or
  `Live: paused` with the reason.

## Narrow terminals

In a narrow terminal the pane is drawn under the transcript with fewer rows.
Its sections then scroll inside one region: the tabs above and Refresh below
stay visible, and `↑ n more` / `↓ n more` count the rows out of view. Focus the
pane (ctrl+x tab) and press PageDown to scroll it. The tab bar wraps onto a
second row after five tabs, so no tab label is cut off at 72 columns.

## Use

```bash
claude --plugin-dir ./plugins/sdlc-dashboard
# in the session:
/sdlc-dashboard
```

The pane runs `kit` from `PATH` as an argument array, never through a shell.
Install the kit CLI first.

The live acceptance procedure (tmux, Claude Code 2.1.346) is in
`scripts/acceptance/sdlc-dashboard/README.md` (from the repository root), with the results it recorded.

Snapshot schema v1 is refused by name (`snapshot is schema v1; this pane reads
v2: update the kit`).

## Install from the marketplace

The kit CLI must be on `PATH` first (Node 22 or later). `kit dashboard snapshot`
ships in `@agentic-sdlc-kit/cli` 2.1.0 and later:

```bash
npm install -g @agentic-sdlc-kit/cli
```

Then, in Claude Code:

```
/plugin install sdlc-dashboard --marketplace shubhamtaywade82/agentic-sdlc-kit
```

## Not in the pane

- Policy decisions and approvals: the kit does not persist them. Activity says
  `UNAVAILABLE` for both.
- Nexum assignments: no assignment source exists in this repository. Activity
  says `UNAVAILABLE`.
- Pull request, merge, release and deployment state: the kit records none of
  them. Delivery says `UNAVAILABLE` for each.

## Layout

- `hooks/register.ts`: the only module the engine loads. A thin host adapter:
  it binds events to the pane layers and owns no SDLC logic.
- `types/index.d.ts`: the state contract for `pane-v2` (plugin.json `types`). Self-contained by rule.
- `src/pane/`: pane state, transitions (`controller.ts`), and the bounded poller
  (`live.ts`).
- `src/services/`: the kit client (runs `kit dashboard snapshot --json`), the
  engine's agent listing, and the trigger rule for tool calls.
- `src/snapshot/`: the local mirror of snapshot v2 and its runtime guard.
- `src/dashboard/`: the view model, one file per tab, the cross-run rules that
  Metrics and Delivery share (`aggregate.ts`), and the live status line.
- `src/components/pane-tree.ts`: lays the view out through an element factory.
- `tests/`: vitest suites. `snapshot-parity.test.ts` keeps the mirror in step
  with `packages/contracts/src/dashboard/`.

## Checks

```bash
pnpm --filter @agentic-sdlc-kit/plugin-sdlc-dashboard typecheck
pnpm --filter @agentic-sdlc-kit/plugin-sdlc-dashboard test
claude plugin validate plugins/sdlc-dashboard
```

`claude plugin validate` checks the manifest and the hooks module, and it passes.
Two kinds of advisory warning remain, and this plugin does not act on either: the
plugin directory icon (needed only for catalog submission), and `TS2307 Cannot
find module 'vitest'` on each test file, which the existing suites draw too.
`pnpm run test` runs the tests.
