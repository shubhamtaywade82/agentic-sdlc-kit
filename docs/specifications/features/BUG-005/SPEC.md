# BUG-005: Keep Context Packs Valid and Bounded

## Overview

Fix the module-card loading, freshness reporting, and truncation defects in context packs. The kit must report malformed card data clearly and never hang or return an over-limit rendered pack.

## Problem

Card JSON is currently cast to `ModuleCard` without contract validation. A stale card reports missing files but cannot identify modified files. Truncation can repeatedly retain a single overlarge card and never terminate.

## Scope

### In Scope

- Validate loaded cards with the existing `ModuleCardSchema`.
- Record per-file hashes for new cards while accepting legacy cards with only the aggregate hash.
- Report changed and missing files accurately when hashes are available, and identify legacy stale files as unverified.
- Bound context-pack rendering; preserve acceptance criteria and return a clear error if those required sections alone exceed the cap.
- Add regression tests for invalid cards, stale-file reporting, and oversized card input.

### Out of Scope

- Automatically generating or editing module cards.
- Changing task selection, acceptance criteria, or module-card content semantics.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Module-card contract and size limits | extend | `packages/contracts/src/context/context-pack.ts:33-58` |
| Card storage and aggregate freshness | extend | `packages/core/src/context/context-pack.ts:29-101` |
| Context-pack composition and rendering | extend | `packages/core/src/context/context-pack.ts:118-219` |
| Context-pack regression coverage | reuse | `packages/core/src/context/context-pack.test.ts:1-185` |

## Functional Requirements

- FR-001: Parse every stored card through the shared Zod contract and return a structured error for invalid data.
- FR-002: Preserve aggregate card hashes and add optional per-file hashes so existing cards remain readable.
- FR-003: Report changed or missing files when per-file hashes exist; for stale legacy cards, label the listed files as unverified rather than guessing which changed.
- FR-004: Truncation must terminate, preserve required criteria, and either return a rendered pack within `MAX_PACK_CHARS` or a clear error when required content alone exceeds the limit.

## Non-Functional Requirements

- NFR-001: Keep context-pack freshness deterministic and filesystem-based.
- NFR-002: Existing cards without per-file hashes continue to load.

## Acceptance Criteria

- ACC-001: Invalid module-card JSON shape returns a contract error and does not throw during list or compose operations.
- ACC-002: Fresh cards report no changed files; changed and missing files are identified when per-file hashes exist; stale legacy cards label their files as unverified.
- ACC-003: A single oversized card cannot cause a non-terminating truncation loop, and successful rendered packs never exceed `MAX_PACK_CHARS`.
- ACC-004: Acceptance criteria remain intact when cards are truncated; if required content alone exceeds the cap, composition returns a clear error.

## Edge Cases

- A legacy card may have only `contentHash` and no per-file hashes.
- All card files may be missing.
- One card or the required acceptance criteria may exceed the rendering cap.

## Dependencies

- Existing module-card and context-pack contracts.

## Risks

- RISK-001 (low): Existing hand-authored cards do not carry per-file hashes; the stale verdict will report their files as unverified until rewritten.

## Open Questions

- Q-001: None. The requirements are fully specified above. (resolved)
