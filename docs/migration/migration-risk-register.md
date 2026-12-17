# Migration risk register (MIG-001)

- R1: Namespace changes may invalidate fingerprints if semantics change. Mitigation: preserve fingerprint inputs.
- R2: Configuration discovery changes may break installs. Mitigation: dual discovery + conflict detection.
- R3: Memory migration may lose data. Mitigation: backups + idempotent migrations.
- R4: Package changes may break consumers. Mitigation: additive APIs + compatibility tests.
- R5: Agents may remove aliases early. Mitigation: deprecation policy + independent review.


## Fail-closed conflict rules
- NAME-002 (nemesis:// -> agentic-sdlc://): normalization occurs before scheme validation and before fingerprint hashing. Historical identifiers remain readable; new writes emit canonical. No implicit fingerprint recalculation.
- NAME-003 (.nemesis/ -> .agentic-sdlc/): canonical directory takes precedence; if both exist and differ materially, report a configuration conflict and fail closed. No automatic merge, overwrite, migration, or deletion. Symlinks are not followed for discovery.

## Deprecation policy
- Legacy aliases are retained until a separately approved deprecation/removal proposal with usage evidence, migration path, and versioning approval. No automatic removal deadline.
