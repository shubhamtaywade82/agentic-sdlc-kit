# Migration risk register (MIG-001)

- R1: Namespace changes may invalidate fingerprints if semantics change. Mitigation: preserve fingerprint inputs.
- R2: Configuration discovery changes may break installs. Mitigation: dual discovery + conflict detection.
- R3: Memory migration may lose data. Mitigation: backups + idempotent migrations.
- R4: Package changes may break consumers. Mitigation: additive APIs + compatibility tests.
- R5: Agents may remove aliases early. Mitigation: deprecation policy + independent review.
