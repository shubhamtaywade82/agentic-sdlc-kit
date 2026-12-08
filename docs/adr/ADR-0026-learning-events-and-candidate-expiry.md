# ADR-0026: Learning events are privacy-safe; memory candidates expire unless reviewed

Status: Accepted (2026-12-08, by the maintainer). Implemented in `packages/core/src/learning/learning-events.ts` and `candidates.ts`.
Date: 2026-11-28
Related ADRs: ADR-0016, ADR-0017, ADR-0023, ADR-0025
Related issues: #47 (CLSE graduation), mods #9 (learning-ledger lifecycle)

## Context

The roadmap's Phase 6 needs outcomes from real runs to feed the kit's memory, without letting an
unreviewed inference become policy and without storing prompts or source code. The existing
`ExperienceCollector` stores free text (`failureSummary`, `humanCorrection`), so it cannot be the
input for a privacy claim.

## Decision

1. **A learning event is a strict record with no free text.** `LearningEventSchema` admits
   enumerations, identifiers, repository-relative paths and counts. Any other key is refused.
   Prompts, model replies, log lines and diffs cannot be represented, so they cannot be stored by
   accident.
2. **Events are append-only** under the gitignored state directory. A corrupt line is an error on
   read, never skipped: a skipped failure would bias what the kit learns.
3. **`kit verify` records one event per run**, built from the report's identifiers, statuses and
   counts. Failing to record it is a warning and never changes the verdict.
4. **Candidates are evidence, not rules.** A rule violated across at least three distinct runs
   becomes a memory candidate with `status:proposed`. A candidate is never a rule and never
   enforceable. Activating a rule is a reviewed Git change, as ADR-0023 requires.
5. **Candidates expire after 30 days unless reviewed.** Expiry marks them and reports the count. It
   never deletes them, and it never touches an active rule.
6. **The canonical memory file is `EngineeringMemoryEntry`** (ADR-0025). The legacy `MemoryEntry`
   file is copied, not moved, by `kit learning migrate-memory`, and each lossy field is listed.
7. **`ExperienceCollector` stays as `kit evolve`'s input** and is not written by new code.

## Consequences

- Recurrence is counted per distinct run, so one noisy run cannot produce a candidate.
- The learning loop proposes; it does not graduate. Graduation to a rule waits on the benchmark
  (#46) and on review, as the roadmap requires.
- Not built: correction capture from human edits, review-comment mining (opt-in, local, needs an
  explicit GitHub or GitLab configuration), and the run-observer hook that would submit events from
  the mods side. Those are follow-ups, each with its own decision.

## Alternatives considered

- **Reuse `ExperienceCollector`**: rejected. It stores free text, so the privacy claim could not
  be made.
- **Auto-promote recurring violations to rules**: rejected. An inferred rule would become policy
  without review, which the roadmap forbids.
- **Delete expired candidates**: rejected. Deletion would hide what was proposed and when.
