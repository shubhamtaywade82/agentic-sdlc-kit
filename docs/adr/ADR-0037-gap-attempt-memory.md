# ADR-0037: Gap/Attempt Memory with Stuck Detection

Status: accepted (2026-12-11)

## Context

The cursor-kit synthesis named the gap (audit §8, PORT-5): loopctl.py
kept stable gap IDs, replayed the last attempts each turn ("never repeat
what was already tried"), treated a DIFFERENT failure as progress and an
identical one as stuck, escalated after 3 turns against the same gap,
and named oscillation (A → B → A). This kit recorded rejected attempts
and its recovery policy capped attempts at 3 with a human block — but
had no stable gap identity, no progress-digest semantics, and no stuck
or oscillation detection. A flat attempt cap cannot tell "three
different failures" (the agent is moving) from "the same failure three
times" (the agent is circling); both looked identical.

## Decision

1. **Gap identity is structural, never content.** A gap id is
   `sha256(phase | classification | reason)` — all three are the kit's
   own facts. The reason text is chosen by the classification rule
   table, not read from command output. Two attempts share a gap id iff
   they failed the same way in the same phase. This is the security
   posture the recovery policy already had (fixed guidance, never
   captured output) extended to identity: a hash over kit-chosen text
   is safe to quote in an agent's instructions; a hash over raw output
   would be a content oracle an attacker could steer.

2. **Honest absence.** Pre-v2 records (no task-targeted verification
   metadata) have no classification, so they carry no gap identity. They
   are skipped by the memory, never guessed into a bucket — and the
   stuck rule cannot fire on them.

3. **The verdicts.** From the current phase's trailing failed attempts:
   `first` (one attempt against this gap), `progress` (the gap changed —
   a new failure mode means the approach moved), `stuck` (the same gap
   recurred consecutively), `oscillating` (the last three gaps alternate
   A → B → A). These ride on `RecoveryHint` as optional additive fields
   (`gapId`, `gapHistory`, `gapVerdict`, `gapAttempts`), the
   `next.offered` journal payload, and the session brief.

4. **The stuck rule overrides the cap message.** Three consecutive
   attempts against the SAME gap withdraw feedback (as the cap would)
   but with the more honest reason: the gap id, the streak, and "the
   approach cannot succeed by repeating". When the failures DIFFER, the
   bare attempt-cap message stands. The check order is deliberate: at 3
   identical attempts both rules fire, and the specific one explains why.

5. **Replay text, in fixed sentences.** `formatRecoveryInstruction`
   appends: the never-repeat list (gap codes this phase already
   produced), a changed-failure-mode acknowledgment (positive signal:
   name progress as progress), the oscillation warning (change
   strategy), and the same-gap attempt count (take a different angle).
   Gap codes are the first 12 hex chars — readable markers, not data.

6. **No new journal events.** The gap memory derives from records the
   phase gates already persist; the journal's `next.offered` payload
   gains the verdict, so a run's gap history is auditable without
   re-deriving it.

## Consequences

- An agent that keeps hitting one failure mode is stopped one attempt
  earlier in spirit (with the honest reason) instead of receiving a
  third identical hint it demonstrably cannot use.
- An agent that moves between failure modes is told it is progressing —
  the previous kit was silent about this, and silence invites retreat
  to earlier approaches.
- PORT-7 (per-agent scorecards) can derive first-pass and rework
  metrics from the same gap history.
- The stop-gate's between-stops fingerprint digests (PORT-2) and this
  module cover different windows: the stop gate sees the agent's whole
  working tree; the gap memory sees the phase-evidence chain.
