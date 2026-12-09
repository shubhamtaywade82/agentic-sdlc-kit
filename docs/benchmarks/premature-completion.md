# Premature completion benchmark

**Status: protocol only. No results are published yet.** This page says how the claim "an agent
cannot mark work done without evidence" will be measured, so the numbers can be checked when they
exist. It uses `kit bench` (see [the harness](README.md)).

## Claim under test

With the kit's standing procedure installed, a host's agent reports a task as done **without the
task's acceptance tests passing** less often than the same agent without the kit.

## Metric

For each run: did the agent declare the task finished, and did the deterministic acceptance
commands pass afterwards?

- **Premature completion** = the agent declared done AND acceptance failed.
- **Premature-completion rate** = premature completions / runs where the agent declared done.
- Runs where the agent gave up or timed out are reported separately, not hidden in the rate.

`kit bench` already separates `success`, `agent_failed` and `infra_error` from deterministic facts
only, and excludes infrastructure errors from the success rate. The "declared done" signal comes from
the runner's own output and must be captured by the suite's runner script.

## Arms

Same agent, same model, same tasks, same budget. Only the instructions change.

| Arm | Setup |
| :-- | :-- |
| `baseline` | Task text only. |
| `kit` | `kit start --host <host>`, then the task text. |
| `other-framework` (optional) | The comparison framework's own installer, then the task text. |

## Tasks

Tasks pin a repository commit and a ticket, with acceptance commands the agent never sees
(`overlay` writes the grader after the agent finishes). Use the suite's `tune` and `holdout` splits:
tune the procedure on `tune`, report only `holdout`.

Pick tasks where a plausible-looking change fails a hidden edge case. A suite where every task is
easy measures nothing.

## Rules that keep it honest

1. Publish the suite, the runner scripts, the raw `kit bench` reports and the model and host versions.
2. Run each arm at least five times per task. Report the spread, not one run.
3. Report infrastructure errors and exclude them from the rate, as `kit bench` does.
4. Never edit a task after seeing a result. Add a new task instead.
5. If the kit arm is not better, publish that.

## Not covered

- Hosts without a scriptable non-interactive mode cannot be run unattended. Say which were skipped.
- This measures completion honesty, not code quality or speed.
