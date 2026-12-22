Resume work package `<WP_ID>` without trusting the previous session summary as current state.

Tasks:

1. Load the work package, current plan revision, execution attempts, acceptance records, and outstanding assertions.
2. Inspect current branch, commit SHAs, working-tree changes, artifacts, and provider state.
3. Reconcile actual state with recorded checkpoints.
4. Identify completed, incomplete, failed, and uncertain attempts.
5. Do not repeat completed or uncertain consequential effects blindly.
6. Revalidate policy, approvals, provider health, repository preconditions, and evidence freshness.
7. Preserve all existing developer changes.
8. Produce a recovery plan containing only remaining safe work.
9. Continue only the next bounded task.
10. Report anything that cannot be established and leave the associated claims unverified.

Do not reset the repository, erase attempt history, or restart every task automatically.
