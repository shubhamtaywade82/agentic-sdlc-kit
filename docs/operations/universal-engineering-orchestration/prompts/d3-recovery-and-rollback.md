Perform the D3 adversarial recovery and rollback work package.

Do not expand functional scope. Add regression tests and the smallest required corrections.

Test:

- Executor crash after local writes.
- Timeout before an effect.
- Simulated timeout-after-request where external-effect certainty is unknown.
- Cancellation.
- Duplicate command and event delivery.
- Stale plan and repository fingerprints.
- Retry after transient failure.
- Fallback after provider failure.
- Equivalent invocation after policy denial.
- Approval pending, expired, revoked, or bound to a changed action where implemented.
- Rollback with idle, waiting, and interrupted work.

Required outcomes:

1. Actual repository and provider state is reconciled before continuation.
2. Uncertain external effects are not blindly retried.
3. Denied effects do not occur through another path.
4. Attempt and outcome history is preserved.
5. Existing developer work remains intact.
6. Rollback does not restore an ungoverned path or competing lifecycle writer.
7. Any unavailable test is reported as not run rather than passed.

Use controlled test doubles for dangerous external conditions. Do not use production or live publication targets.
