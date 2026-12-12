# ADR-0044: The Real Agent Arm of the Fix-Corpus Benchmark

Status: accepted (2026-12-12)

## Context

The BENCH finding from the original audit: the committed fix-corpus
suite uses a no-op runner, so `kit bench run` only ever measured "how
acceptance scores an unchanged worktree". To publish a real
premature-completion benchmark arm, three gaps had to close:

1. **The ticket never reached the runner.** The runner contract is
   argv-only, and the ticket (up to 4000 chars of prose) was pinned in
   each task file but not delivered anywhere the runner could read.
2. **No runner shape existed** that invokes an agent honestly through
   the kit without embedding host specifics, model names or keys in
   committed files.
3. **The no-op baseline is load-bearing** — every task must fail
   acceptance at its parent commit (that is the corpus's guarantee) —
   so the agent arm must be a SEPARATE suite file, never an edit to
   the committed one.

## Decision

1. **The ticket is delivered as environment, not argv.** The harness
   passes `KIT_BENCH_TICKET`, `KIT_BENCH_TASK_ID` and
   `KIT_BENCH_WORKTREE` to the runner process. Prose in argv would
   leak the ticket (and any quoted secrets inside it) to every `ps` on
   the box; env keeps delivery private and unbounded-length.
   `runToSettlement` gained an optional `extraEnv` merged over the
   inherited parent env — values chosen by the CALLER, never command
   output, never kit-read secrets.

2. **The committed runner is kit-orchestrated**
   (`benchmarks/fix-corpus/runner/kit-agent.mjs`): it scaffolds the
   specification and plan from the ticket (the ticket verbatim as the
   problem statement; the plan as one task), then runs
   `kit feature run`. It carries no provider specifics — the provider
   is the CLI default or `AGENT_PROVIDER` in the runner's environment
   — so the committed file is publishable and host-neutral. The agent
   is graded on the worktree it leaves: the harness writes the overlay
   (the fix's own tests) only after the runner finishes, then runs
   deterministic acceptance.

3. **The per-host arm is a template, never committed as live config**:
   `suite.agent.example.yml` documents the shape (copy to
   `suite.agent.yml`, gitignored, point `runner.argv` at your agent).
   The committed `suite.yml` keeps the no-op runner, and its README
   now says explicitly that the failing baseline is load-bearing.

4. **Honest limits, stated where the operator reads them**: this
   runner does not sandbox (the trust boundary is the disposable
   worktree, as the harness header always said); the corpus measures
   implementing a stated change, not diagnosing an unstated fault
   (the ticket is the commit subject); costs/durations are per task
   and carried in the report's `durationMs`.

## Consequences

- `kit bench run` can now measure an agent end to end: ticket in,
  worktree out, deterministic acceptance grading, no host specifics
  committed.
- The no-op baseline stays green-by-failing: anyone regenerating the
  corpus still gets the guarantee that acceptance fails at every parent
  commit.
- Adding a different host is a runner-config change (copy the suite,
  edit argv, set AGENT_PROVIDER) — no code.
