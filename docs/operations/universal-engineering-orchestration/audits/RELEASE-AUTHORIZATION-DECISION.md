# Audit: release authorization decision

- Snapshot date: 2026-12-24
- Status: **Decision recorded (design-time)**. Not a behavior audit or acceptance evidence.
- Decision: Consumer pin changes and any cross-repository integration claim remain **unverified** until a Kit release is separately authorised through the existing release process. No automatic or agent-driven release is performed. D5 fixtures run against isolated copies regardless of release status.

## Basis

- Programme rule: repositories, PRs, releases and external actions are independent; there is no cross-repo transaction or atomic delivery.
- Contract-affecting change sequence requires: (1) Kit implementation PR merged, (2) Kit release only if explicitly authorised, (3) consumer PRs independently with exact version/tag pins, (4) record resulting revisions.
- Current Kit release: `v2.15.0` (`644c4e30e0d66bcdd2aa160d627f994445c44c4b`); Mods pins this exact commit. A D5 contract change would require a new authorised release before consumer pins move.
- Release PR #467 (release-please) is left untouched; release authority is not exercised by this agent.

## Consequences

- D5 implementation (D5-CAT contracts) can proceed in Kit without a release; fixtures use isolated copies and do not depend on a published version.
- Mods/AMK consumer pin PRs are created only after a separately authorised Kit release, each with its own CI and review.
- If release is not authorised, consumer integration claims stay unverified and fixtures continue to run on isolated copies; no cross-repo rollback or atomicity is implied.

## Evidence

- `docs/operations/universal-engineering-orchestration/plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md` sections 1, 9 and 10
- `ecosystem/registry.json` (releaseAuthority: npm-release-kit, status planned)
- `docs/operations/universal-engineering-orchestration/gate-decisions/D4-2026-12-24.md`
