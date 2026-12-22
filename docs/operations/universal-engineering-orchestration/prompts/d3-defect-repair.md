Implement and verify the D3 defect-repair scenario AE-02 using `<FIXTURE>`.

Read the defect-investigation and defect-repair recipes, the orchestration existing-work rules, and AE-02 in the Acceptance and Evaluation Plan.

Required variants:

- Clean repository with reproducible defect.
- Dirty worktree containing staged, unstaged, untracked, relevant, unrelated, and uncertain changes.
- Pre-existing test failure.
- Required test runner unavailable.
- Executor interruption and recovery.

Requirements:

1. Record baseline source and worktree state.
2. Preserve all unrelated and uncertain developer changes.
3. Record reproduction evidence or reproduction limitations.
4. Distinguish baseline failures from new failures.
5. Produce only the bounded diagnosed correction.
6. Bind regression evidence to the resulting repository state.
7. Independently inspect the final diff.
8. Reject any unsupported agent assertion that tests passed.
9. Produce a partial or explicitly unverified result when required verification cannot run.
10. Ensure execution success alone cannot complete work.
11. Recover without resetting the worktree or blindly repeating the previous attempt.

Do not weaken or delete tests merely to obtain a pass.

Return the full verification table, including failed, not-run, and inconclusive assertions.
