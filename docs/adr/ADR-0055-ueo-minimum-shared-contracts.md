# ADR-0055: Minimum shared contracts for the Universal Engineering Orchestration design

Status: proposed (2026-12-21)
Related ADRs: ADR-0021 (host-driven protocol), ADR-0023 §4 (technology neutrality), ADR-0033 (acceptance criteria hash lock), ADR-0052 (work intake, work kinds and adaptive gate posture), ADR-ECO-001 (canonical repository ownership), ADR-ECO-003 (Kit / Mods boundary)

## Context

The Universal Engineering Orchestration design (issue #367) proposes six minimum shared contracts:

- `WorkId`
- `WorkRequest`
- `WorkProjection`
- `EvidenceRecord`
- `Outcome`
- `RepositorySnapshot`

The contributor guide requires an ADR for a change to the public contract surface, and asks for contract changes to arrive in their own pull request. ADR-0052 (merged on 2026-12-20) already provides work contracts in `packages/contracts/src/work/`: `WorkKind`, `WorkMaturity`, `VerificationProfile`, `WorkRoute`, `WorkStartingPoint`, `WorkPosture`, `CapabilityRef` and `WorkKindScore`. The request input, `WorkRequestInput`, is a TypeScript interface in `packages/core/src/work/classify.ts:10`, not a published contract. The register also has an open item, KIT-023, for shared work identity, which is unimplemented.

The owner decided the target contract set on 2026-12-21 (Q5 in `docs/architecture/universal-engineering-orchestration/CODE_BASELINE.md` §6): of the 18 contracts the design proposes, only three are new, `CapabilityDescriptor`, `WorkProgress` and `WorkOutcome`. The other 15 become versioned extensions of, or reuse of, existing contracts. This ADR decides only what D1 adds; it does not change Q5.

## Decision

1. **No new contract schema is added in D1.** This is a decision about timing, not about the target set, which Q5 fixes. The work module's contracts (ADR-0052) are sufficient for the read-only explanation scenario (AE-01). The six proposed contracts were compared with them and with the code that exists, and none is missing from the first slice.
2. **`WorkId` is deferred.** Shared identity across components is the subject of KIT-023, which is proposed and unimplemented. Adopting a `WORK-NNN` format now, before that item is settled, would create a second identity scheme.
3. **`WorkRequest` is covered for D1 by an internal type.** `WorkRequestInput` is a TypeScript interface in `packages/core/src/work/classify.ts:10`, with no published schema. It is text and attachments, which is all the read-only scenario needs. No persisted `WorkRequestSchema` is added in D1. Publishing the request input is a separate decision; CODE_BASELINE §4 recommends it.
4. **`RepositorySnapshot` is reused, not duplicated.** `RepositorySnapshotSchema` in `packages/contracts/src/dashboard/snapshot.ts` and `SnapshotProvenanceSchema` in `packages/contracts/src/code-intelligence/provider.ts` already cover repository, revision, dirty state and provenance. A third snapshot schema was added and removed again on the documentation branch.
5. **`EvidenceRecord`, `WorkProjection` and `Outcome` are deferred.** They are needed for governed writes and broader scenarios (D3 and D4). `Outcome`'s five result states (`passed`, `failed`, `inconclusive`, `not_run`, `not_applicable`) are used in acceptance records, but no code consumer exists. A contract is added only when a code consumer appears, per the "keep contracts minimal" rule in the canonical README.
6. **The `OutcomeStatus` enum is not added in this ADR.** It is added in the pull request that first needs it, with its own test, and it is added to `packages/contracts/src/work/` only then.

## Alternatives considered

- **Publishing the six schemas now.** Rejected: they duplicate contracts that already exist or are not needed, they have no consumer, they have no design record, and they contradict the "minimum sufficient implementation" rule. They were added and then removed again on the documentation branch.
- **Adopting `WORK-NNN` as the shared identity.** Rejected: KIT-023 is open and unimplemented, and a format chosen before that item is settled could conflict with it.

## Consequences

- D1's implementation is this ADR. No contract code changes. No pull request other than the documentation one is opened.
- The `WP-D1-CONTRACT-FOUNDATION` work package is updated to record this decision and the remaining open questions.
- The six proposed contracts return only through a design record and a pull request of their own, after comparison with KIT-023 and ADR-0052.

## Follow-ups

- The three new contracts that Q5 names, `CapabilityDescriptor`, `WorkProgress` and `WorkOutcome`, are added in a pull request of their own, after D1, with an ADR and tests written first. `WorkOutcome` is the contract the `Outcome` result states above belong to.

- KIT-023 settles `WorkId`.
- D3 decides `EvidenceRecord` and `WorkProjection`.
- D4 decides when `WorkOutcome` gets its first code consumer.

Open questions: none that block this decision.
