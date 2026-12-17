# BUG-006: Detect Exact Near-Clone Symbol Names

## Overview

Correct exact-name matching in the advisory near-clone gate so a plan that names an existing camel-case, snake-case, or kebab-case symbol is reported as an exact match.

## Problem

The gate normalizes a symbol label and checks whether that full string exists as one task token. Task tokenization splits camel-case names, so exact symbol mentions are reduced to separate words and reported only as partial matches.

## Scope

### In Scope

- Normalize the full task text and symbol label consistently for exact-name matching.
- Keep partial matching, provider search bounds, warning-only behavior, and deduplication unchanged.
- Add regression coverage for exact matches and separated word forms.

### Out of Scope

- Semantic or structural clone detection.
- Changing provider health, query limits, or near-clone warning policy.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Existing symbol tokenization and stop words | extend | `packages/core/src/planning/near-clone-gate.ts:20-67` |
| Bounded symbol search and finding construction | reuse | `packages/core/src/planning/near-clone-gate.ts:94-154` |
| Near-clone gate tests | reuse | `packages/core/src/planning/near-clone-gate.test.ts:65-143` |

## Functional Requirements

- FR-001: Exact matching recognizes the complete symbol label in normalized task text, including camel-case and separator variants.
- FR-002: A match with only shared distinctive tokens remains partial; the gate remains advisory.

## Non-Functional Requirements

- NFR-001: Matching remains deterministic and independent of model output.

## Acceptance Criteria

- ACC-001: A task naming `parseUserSession` produces one finding with `match: exact` and the exact-match message.
- ACC-002: A task describing a concept with two shared symbol tokens but not naming the full label remains a partial finding.
- ACC-003: Provider-disabled and unhealthy cases continue to skip honestly without findings.

## Edge Cases

- Symbol names and task text may use different punctuation or camel-case boundaries.
- Common stop words must not turn a partial match into an exact match.

## Dependencies

- Existing code-intelligence provider contract.

## Risks

- RISK-001 (low): Aggressive normalization could turn partial names into exact matches. Mitigation: compare the full normalized identifier sequence and retain separate tests for partial overlap.

## Open Questions

- Q-001: None. The exact-match definition is specified above. (resolved)
