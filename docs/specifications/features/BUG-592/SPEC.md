# BUG-592: Compatibility check ignores the target revision

## Overview

`validateCompatibility` (`packages/core/src/work/compatibility-validation.ts`) accepts `targetRevisionSha` and never compares it, so a wrong target is reported as `compatible`. Source: issue #592.

## Problem

Expected:

- A target revision that differs from the relationship revision is reported as `incompatible`, with a violation naming both.
- When the revisions match but no contract content was compared, the result is `inconclusive`.

Actual:

- Any target revision yields `compatible` with no violations.
- Matching revisions yield `compatible` although no contract content is compared.

## Scope

### In Scope

- Check `targetRevisionSha` against `relationship.revision.commitSha`.
- Return `inconclusive` when there is no violation, because the function compares no contract evidence.
- Tests for both, and the matching update to the D7 work package wording.

### Out of Scope

- Comparing contract content, new inputs, new result values.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| `CompatibilityResult` enum, which already has `inconclusive` | reuse | `packages/contracts/src/work/compatibility-validation.ts` |
| `validateCompatibility` | extend | `packages/core/src/work/compatibility-validation.ts` |

## Functional Requirements

- FR-001: A target revision mismatch yields `incompatible` with a target violation.
- FR-002: With no violations and no contract evidence compared, the result is `inconclusive`.
- FR-003: The exported signatures and the source and evidence checks are unchanged.

## Non-Functional Requirements

- NFR-001: No new dependencies.

## Acceptance Criteria

- ACC-001: A target revision mismatch returns `incompatible` and a violation that contains the target revision.
- ACC-002: Matching revisions with no contract evidence return `inconclusive` with no violations.
- ACC-003: The core package tests and typecheck pass.

## Edge Cases

- Source and target both mismatched: both violations are reported.

## Dependencies

- None.

## Risks

- RISK-001 (low): `compatible` is no longer returned by this function until contract comparison exists. No package calls it today.
