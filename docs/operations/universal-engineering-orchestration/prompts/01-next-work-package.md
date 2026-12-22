Read `<DOCS_DIR>/README.md` and follow its AI agent operating contract.

Select and execute exactly one ready work package that advances the earliest unmet roadmap gate.

Before implementation:

1. Confirm that the work package's dependencies have current acceptance evidence.
2. Inspect current source, tests, public interfaces, consumers, stored state, and existing worktree changes.
3. Inspect relevant active PRs separately if access is available.
4. Establish baseline checks and record pre-existing failures.
5. Define the work package's non-goals, positive assertions, negative assertions, degraded behavior, recovery requirements, and rollback behavior.
6. Stop and request a decision if material scope, authorization, or target ambiguity remains.

Implement the smallest useful behavioral change using repository conventions and test-first development for platform behavior.

Do not:

- Implement unrelated roadmap stages.
- Reset, clean, overwrite, stash, or otherwise discard existing developer work.
- Add contracts, providers, agents, recipes, or infrastructure without a current consumer.
- Bypass policy through fallback, retry, recovery, delegation, a shell, or a legacy path.
- Merge, publish, deploy, change release tags, access production credentials, or perform destructive Git operations.
- Convert missing verification into passing evidence.

After implementation, run all relevant authorized checks and report the outcome using the work-package report format in the README.

If required acceptance evidence is unavailable, return partial or unverified completion rather than claiming completion.
