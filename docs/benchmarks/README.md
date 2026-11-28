# Agent regression benchmark (`kit bench`)

Measures the harness, not only the code (issue #46). A suite pins a runner and tasks. Each task
pins a repository commit, a ticket, deterministic acceptance commands and a time budget.

## Layout

```text
<suite>/
  suite.yml          schemaVersion, name, version, runner: { argv, timeoutMs }
  repo/              the git repository the tasks pin commits in (must live inside the suite)
  tasks/*.yml        one task per file: id, title, split (tune|holdout), repository, commit,
                     ticket, acceptance (argv arrays), budget.timeoutMs
```

`repository` must be inside the suite directory. A traversal path is refused, so a suite is
self-contained. Quote every commit sha in YAML: an all-digit sha parses as a number and is refused.

## Scoring

Each run is one of three outcomes, from deterministic facts only:

- `success`: the runner finished and every acceptance command exited 0.
- `agent_failed`: the runner exited non-zero, exceeded its budget, or an acceptance command failed.
- `infra_error`: the worktree could not be created, or a runner or acceptance tool is not installed.

Infrastructure errors are reported apart and are excluded from the success rate. A broken
environment is not a model result.

The success rate comes with a Wilson 95% interval. On a small sample the interval is wide, and
the report says so.

## Splits

`holdout` tasks are never used to tune prompts or skills. Reports show the two splits separately.

## What this runner is not

- It is not a sandbox. The runner and the acceptance commands execute the repository under test,
  with the same trust `kit verify` gives a project's own commands. A worktree isolates the working
  tree, not the process. Real isolation is roadmap Phase 8, not built.
- It does not call a model. The runner is an argv you configure. The CI suite uses a deterministic
  fixture runner. A real model run needs an approved budget and a configured runner command.

## Commands

```bash
kit bench run --suite <dir> [--out report.json] [--json]
kit bench report --from report.json [--md]
```
