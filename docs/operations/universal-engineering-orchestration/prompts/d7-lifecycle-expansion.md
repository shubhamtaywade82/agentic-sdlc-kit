Implement exactly one D7 lifecycle activity:

Activity: `<TAXONOMY ACTIVITY>`
Requested outcome: `<DEVELOPER OUTCOME>`
Fixture: `<FIXTURE>`

Do not implement an entire lifecycle family.

Before implementation, document:

- Measured demand or confirmed risk justifying this activity.
- Starting points and repository shapes.
- Host and execution paths.
- Maturity targets.
- Recipe and capability needs.
- Required claims and evidence.
- Policy and approval behavior.
- Failure, degradation, recovery, and rollback behavior.
- Explicit unsupported scope.

Implement the smallest recipe and provider integration needed for the fixture.

Test positive, negative, inconclusive, unsupported, provider-unavailable, and recovery cases appropriate to the activity.

Update only this activity's coverage and support record. Keep it designed, implemented, partially verified, preview, or supported according to actual evidence.
