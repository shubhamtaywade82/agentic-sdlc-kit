# Agent regression benchmark (`kit bench`)

Measures the harness, not only the code (issue #46). A suite pins a runner and tasks. Each task
pins a repository commit, a ticket, deterministic acceptance commands and a time budget.

## Layout

```text
<suite>/
  suite.yml          schemaVersion, name, version,
                     runner: { argv, timeoutMs, setup?: { argv, timeoutMs } }
  repo/              the git repository the tasks pin commits in (must live inside the suite)
  tasks/*.yml        one task per file: id, title, split (tune|holdout), repository, commit,
                     ticket, acceptance (argv arrays), overlay?, budget.timeoutMs
```

## Order of one run

For each task, in a disposable worktree at the pinned commit:

1. `runner.setup` (optional, once per worktree). Its failure is an infrastructure error.
2. `runner.argv`, the agent under test, under the task budget.
3. `overlay` (optional). Each entry writes one file from a named commit into the worktree.
4. `acceptance`, each argv in order, every one must exit 0.

`overlay` is how a suite grades a task without the agent seeing the grader. The file is written
after the agent has finished, so an edit the agent made to that path is replaced before acceptance.
Each overlay path is repo-relative, with no traversal. Each commit is a full sha.

`repository` must be inside the suite directory. A traversal path is refused, so a suite is
self-contained. Quote every commit sha in YAML: an all-digit sha parses as a number and is refused.

## Scoring

Each run is one of three outcomes, from deterministic facts only:

- `success`: the runner finished and every acceptance command exited 0.
- `agent_failed`: the runner exited non-zero, exceeded its budget, or an acceptance command failed.
- `infra_error`: the worktree could not be created, a setup command failed or is not installed, an
  overlay file could not be read from its commit, or the runner or an acceptance tool is not installed.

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

## Fix corpus

`benchmarks/fix-corpus/` is derived from this repository's own fix commits by
`scripts/derive-fix-corpus.mjs`. Each task is accepted only after it has been validated against its
own fix: the overlaid tests fail at the parent, and pass once the fix's source is in place. See
`benchmarks/fix-corpus/README.md` for the derivation, its validation, and its limits.

## Commands

```bash
kit bench run --suite <dir> [--out report.json] [--json]
kit bench report --from report.json [--md]
node scripts/derive-fix-corpus.mjs [--write]   # derive and validate the fix corpus
```
