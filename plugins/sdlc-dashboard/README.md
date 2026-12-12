# sdlc-dashboard

A native Claude Code pane (`/sdlc-dashboard`) that shows the state of the
current repository and its feature runs, read from the kit.

## What it shows

| Tab | Source (kit record) |
| --- | --- |
| Overview | repository (git branch, HEAD), selected run, next action, task progress |
| Workflow | lifecycle stage placed from the run's required action |
| Tasks | task counts from the validated plan and the run state |
| Evidence | the run's journal: event count, tail anchor, last event |

Every value comes from `kit dashboard snapshot --json`. A value the kit could
not read is shown as `UNKNOWN`, `UNAVAILABLE` or `PARTIAL` with its reason.
A failed read drops the previous snapshot: the pane never shows stale state as
current.

Not yet in the pane: per-task dependency graph, per-check verdicts and
commit/diff fingerprints (not in snapshot schema v1), agents, governance,
metrics, delivery, and live polling.

## Use

```bash
claude --plugin-dir ./plugins/sdlc-dashboard
# then, in the session:
/sdlc-dashboard
```

The pane runs `kit` from `PATH`. Install the kit CLI first.

## Layout

- `hooks/register.ts`: the only module the engine loads. Wires events to the
  pane layers. Imports nothing but its own files and `claude-code`.
- `src/pane/`: pane state, transitions, and the controller (stale-read guard).
- `src/services/kit-client.ts`: runs `kit dashboard snapshot --json` as an
  argument array and validates the output.
- `src/snapshot/`: local mirror of snapshot v1 and its runtime guard.
- `src/dashboard/`: view model (one file per tab).
- `src/components/pane-tree.ts`: lays the view out through an element factory.
- `tests/`: vitest suites. `snapshot-parity.test.ts` keeps the mirror in step
  with `packages/contracts/src/dashboard/snapshot.ts`.

## Checks

```bash
pnpm --filter @agentic-sdlc-kit/plugin-sdlc-dashboard test
pnpm --filter @agentic-sdlc-kit/plugin-sdlc-dashboard typecheck
claude plugin validate plugins/sdlc-dashboard
```

`hooks/register.ts` is outside the `tsc` project: the engine's declarations for
`claude-code` are only available at validation time, so the adapter is checked
by `claude plugin validate`.
