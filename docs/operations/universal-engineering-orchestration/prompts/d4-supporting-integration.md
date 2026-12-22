Implement exactly one supporting integration required by the current D4 work package.

Integration: `<PROVIDER OR HOST>`
Work package: `<WP_ID>`

Read the relevant sections of the Integration Architecture, Migration Map, Governance Model, and Acceptance Plan.

Requirements:

For a host:
- Submit, correct, continue, cancel, and inspect work through the real host.
- Keep presentation state separate from lifecycle state.
- Test disconnect and reconnect.
- Ensure dismissal or timeout is not approval.
- Prevent direct consequential-provider bypass.

For memory:
- Retrieve bounded relevant records with provenance, review state, and freshness.
- Treat recalled memory as context, not current verification or policy.
- Test memory/source conflicts and provider unavailability.
- Submit learning proposals without automatically modifying policy.

For CI:
- Bind observations to repository, base, head, and CI-run identities.
- Reject stale evidence for current claims.
- Separate findings, remediation, external comments, and merge.
- Test provider unavailability honestly.

Use the actual provider or host for support claims. Test doubles alone are insufficient for live interoperability declarations.

Implement only this integration, run its acceptance tests, and report unsupported operations separately.
