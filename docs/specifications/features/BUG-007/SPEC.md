# BUG-007: Require Journal Proof Before Injecting Lessons

## Overview

Make the protected lesson lifecycle require a matching event on the verified `protected-lessons` journal chain before an active lesson can influence session context.

## Problem

The injector trusts a human-shaped line in `decisions.jsonl`. An agent able to edit kit state can add that line and change a lesson file to `active`, causing unapproved guidance to be injected without a corresponding journal event.

## Scope

### In Scope

- Verify the protected-lessons journal chain and its tail anchor before trusting lesson transitions.
- Require the latest human decision in `decisions.jsonl` to match a verified journal event for the same lesson and status.
- Treat missing journals as no verified decisions and fail closed on invalid or truncated journals.
- Apply the same proof check to active-lesson injection and forged-active reporting.
- Add tests for a forged human trail and a corrupted journal.

### Out of Scope

- Cryptographic identity verification of a host that declares itself human.
- Changing the lesson transition lifecycle or decision file format.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Lesson decision file and transition writer | extend | `packages/core/src/learning/lesson-store.ts:143-175,432-512` |
| Hash-chain and anchor verification | reuse | `packages/core/src/workflows/journal.ts:279-337` |
| Journal event reading | reuse | `packages/core/src/workflows/journal.ts:228-276` |
| Protected lesson regression tests | reuse | `packages/core/src/learning/lesson-store.test.ts:201-230` |

## Functional Requirements

- FR-001: An active lesson is injectable only when the file, latest decision record, and a verified journal event agree on lesson id, active status, and human actor.
- FR-002: A missing journal proves no decisions; a corrupt or truncated journal fails closed and injects no lesson.
- FR-003: Forged-active reporting uses the same verified proof rule as injection.

## Non-Functional Requirements

- NFR-001: Keep the existing declared-actor trust model; the journal proves recorded workflow evidence, not human identity.

## Acceptance Criteria

- ACC-001: A forged `by: human` decision line plus an active lesson file without a journal event is not injected and is reported as forged.
- ACC-002: A valid human transition recorded by `transitionLesson` remains injectable.
- ACC-003: A corrupted or truncated protected-lessons journal cannot authorize lesson injection.
- ACC-004: An agent decision remains non-authoritative even when its JSONL line is present.

## Edge Cases

- A proposed lesson exists before any journal file is created.
- A journal is present but its hash chain or tail anchor is invalid.
- The journal contains several transitions; only the latest verified transition governs.

## Dependencies

- Existing append-only journal and lesson decision schemas.

## Risks

- RISK-001 (medium): Cross-checking introduces a journal read on lesson injection. Mitigation: one bounded read of the small lesson journal per session brief.

## Open Questions

- Q-001: None. The existing journal chain is the proof source. (resolved)
