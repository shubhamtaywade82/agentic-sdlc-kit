# Fix corpus (issue #46)

Tasks derived from this repository's own `fix` commits by `scripts/derive-fix-corpus.mjs`. The suite
is `suite.yml`. `repo` is a symlink to the repository root, because a task's repository must live
inside its suite directory. `tasks/` and `derivation.json` are written by the derivation.

## The `repo` symlink and follow-symlink tooling

`repo` is committed as a self-referential symlink (`benchmarks/fix-corpus/repo` → `../..`, git mode
`120000`). The bench harness resolves it per task (`packages/cli/src/application/bench/harness.ts`,
`path.resolve(loaded.dir, task.repository)`) to create disposable worktrees — it is functional
suite machinery, do not delete or move it.

Tools that follow symlinks (ripgrep `--follow`, some glob walkers) hit a file-system loop through it.
It is listed in the root `.gitignore` and `.rgignore`, so ripgrep and git ignore it by default and
searches complete without traversing the loop; if your tool still reports "File system loop found",
run it with symlink-following disabled (`rg` without `--follow`, `find -P`) or from outside the repo.

## Derivation

- **Candidates:** non-merge commits whose subject starts with `fix` (case-insensitive), with a parent.
- **Shape:** a candidate changes at least one test file and at least one source file. Test files are
  `packages|plugins|mods/*/src/**/*.{test,spec}.*`, `scripts/*.test.ts`, and `tools/ci-agent/test/*.test.ts`.
  Source files are the non-test `.ts/.tsx/.mjs/.js` files under the matching source trees.
- **Duplicates:** commits with the same `git patch-id` are cherry-picks. The oldest is graded; the rest
  are recorded in `derivation.json` as `duplicate_of_<sha>`.
- **Task:** `commit` is the parent. `overlay` is the candidate's test files at the fix commit. `ticket` is
  the commit subject. `acceptance` is the setup steps, then each test step once: the workspace build for
  packages, `npm ci` for `tools/ci-agent`, then vitest per package file, `node --import tsx --test` for
  `scripts/`, or `npm --prefix tools/ci-agent test`.

## Validation

Each candidate is checked before it becomes a task, in a worktree at its parent:

1. `pnpm install --frozen-lockfile`. A failure rejects it as `setup_failed`.
2. The fix's test files are overlaid and acceptance runs. It must fail at a test step. A pass rejects
   it as `noop_passes`; a failure at a setup step rejects it as `setup_fails_at_parent`.
3. The fix's source files are written from the fix commit and acceptance runs again. It must pass,
   or the candidate is rejected as `oracle_fails`.

Only candidates that pass all three are written. `derivation.json` lists every accepted task and every
rejection with its reason, so the corpus can be audited against the history.

## Splits

Accepted tasks are ordered oldest first. Every third is `holdout`; the rest are `tune`. The rule is
index-based, so regenerating from the same history yields the same split.

## Limits

- **The ticket is the commit subject.** It describes the intended change, often by naming it. This
  corpus measures implementing a stated change, not diagnosing an unstated fault.
- **ci-agent tasks are graded by the whole offline suite.** `tools/ci-agent/test/run.ts` has no per-file
  filter, so a noop failure there is a suite failure, not a per-test one.
- **Source is written whole-file from the fix commit.** A file the fix deletes is not removed from the
  worktree during validation.
- **The committed runner is a no-op** (`process.exit(0)`). `kit bench run` on this suite measures the
  baseline: how acceptance scores an unchanged worktree. The committed baseline is load-bearing:
  every task must fail acceptance at its parent commit (that is the corpus's guarantee), so the
  no-op arm must keep failing acceptance; do not "fix" it.
- **The agent arm** (BENCH, ADR-0044): `suite.agent.example.yml` + `runner/kit-agent.mjs`. The harness
  delivers the task's ticket to the runner as `KIT_BENCH_TICKET` (env, not argv — prose in argv leaks
  to `ps`), with `KIT_BENCH_TASK_ID` and `KIT_BENCH_WORKTREE`. The committed runner scaffolds the spec
  and plan from the ticket and runs `kit feature run` — kit-orchestrated, provider via `AGENT_PROVIDER`.
  Copy `suite.agent.example.yml` to `suite.agent.yml` (gitignored: it names YOUR runner), point
  `runner.argv` at your agent, and run `kit bench run --suite <suite-dir>` with the copied suite.
  The runner finishes, the overlay (the fix's own tests) is written, then deterministic acceptance
  runs: the agent is graded on the worktree it leaves, never on what it prints.
- **Validation does not run a model.** Both checks are deterministic. The corpus changes when the
  history changes, so the counts are whatever `derivation.json` records for the current history.

## Regenerate

```bash
node scripts/derive-fix-corpus.mjs            # report only
node scripts/derive-fix-corpus.mjs --write    # rewrite tasks/ and derivation.json
```
