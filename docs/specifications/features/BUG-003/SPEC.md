# BUG-003: Restore Technology-Neutral Doctor Help Text

## Overview

Merging the deep-audit PRs made `main` fail `pnpm run check:tech-neutrality`. PR #229 added a fourth `pnpm` reference to `packages/cli/src/commands/doctor.ts` inside the new `--help` output, while `scripts/tech-neutrality.baseline.json` allows three. The boundary gate had only started running on every PR with #223, after #229 was opened, so the growth was not caught before merge.

## Problem

1. **Expected:** `kit doctor --help` names no package manager, and the technology-neutrality ratchet passes with the committed baseline unchanged.
2. **Actual:** the help text reads `Verifies node/pnpm versions, the declared execution profile...`, adding a fourth `pnpm` occurrence. `tsx scripts/check-tech-neutrality.ts` reports `packages/cli/src/commands/doctor.ts: pnpm 4 (allowed 3)` and exits 1.

## Scope

### In Scope
- Add a regression test in `packages/cli/src/commands/doctor.test.ts` that runs `kit doctor --help` and asserts the output contains no `pnpm` token.
- Rephrase the help line to `Verifies the Node and package-manager versions...` so `doctor.ts` keeps exactly the three baseline references (header comment, availability row, missing row).

### Out of Scope
- Raising or lowering `scripts/tech-neutrality.baseline.json`; the baseline must not grow.
- Technology references outside `packages/cli/src/commands/doctor.ts`.

## Actors

- DoctorCommand: prints per-command help without naming a technology.
- TechNeutralityRatchet: enforces the committed per-file baseline.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Doctor help output | extend | `packages/cli/src/commands/doctor.ts:32-45` |
| Doctor command tests | extend | `packages/cli/src/commands/doctor.test.ts:20-34` |
| Tech-neutrality ratchet | reuse | `scripts/check-tech-neutrality.ts:70-95` |

## Functional Requirements

- FR-001: `kit doctor --help` and `kit doctor -h` must not contain the `pnpm` token.
- FR-002: `packages/cli/src/commands/doctor.ts` must contain exactly the three baseline `pnpm` references.
- FR-003: `scripts/tech-neutrality.baseline.json` must not change.

## Non-Functional Requirements

- NFR-001: The non-help `kit doctor` output and its existing tests remain unchanged.

## Acceptance Criteria

- ACC-001: A new `doctor.test.ts` case runs `doctorCommand` with `--help` and asserts the captured output does not match `/pnpm/i`; the case fails before the fix and passes after.
- ACC-002: `scripts/tech-neutrality.test.ts` asserts `doctor.ts` matches its committed baseline (fails on the added reference), and `pnpm run check:tech-neutrality` exits 0 with the baseline file unchanged.

## Edge Cases

- The `-h` alias shares the same help path and is covered by the same assertion.

## Dependencies

- #229 (introduced the help text) and #223 (made the gate run on every PR).

## Risks

- RISK-001 (low): Help text only; no runtime behavior changes and no baseline movement.

## Open Questions

- Q-001: None.
