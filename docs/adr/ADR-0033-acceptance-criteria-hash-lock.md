# ADR-0033: Acceptance-Criteria Hash Lock

Status: accepted (2026-12-11)

## Context

A feature run's plan (`docs/plans/<featureId>/plan.json`) carries, per task, an `acceptanceCriteria` array: the definition of done that phase evidence is recorded against. Until now nothing bound the evidence to those criteria — the plan file was freely editable while the run kept collecting a Red → Green → Refactor chain. A later ticket (or the agent itself) could silently redefine what "green" means, and `finalizeFeatureRun` would still certify completion against evidence gathered under the old definition. The deep audit's WF-02 finding named the agent-authored half of this hole (verification commands); the criteria half is this decision. cursor-sdlc-kit (v1.10.0) hash-locks its acceptance gates at grooming; this ports that capability onto the kit's own journal substrate (PORT-1 of the cross-kit synthesis).

## Decision

1. **Grooming locks, gates enforce.** `kit feature <id> start` (re)writes a committed `docs/plans/<featureId>/criteria-lock.json`: one entry per task — the criteria TEXT plus a SHA-256 over the canonical (key-sorted JSON) serialization of that criteria array — and a `lockHash` covering `{featureId, entries}`. `runTddPhase`, `runStrengthPhase`, `finalizeFeatureRun`, and `kit validate-plan` all compare the live plan against the lock and refuse on drift before recording or certifying any evidence.
2. **The gate set is frozen, not just the text.** A task added or removed after start is drift too: the lock covers the gate SET, so a plan that gains or loses tasks is a different plan.
3. **Re-locking is a human decision.** Deliberate drift is accepted only via `kit accept-changes <feature-id> [--preview]`: human-only (an agent-declared invocation via `--host`/`KIT_HOST is refused, exit 3), it renders the criteria diff for the human, re-locks over the current plan, and journals `criteria.accepted` with `previousLockHash` → `lockHash`.
4. **The journal is the acceptance ledger.** `criteria.locked` (grooming) and `criteria.accepted` (re-lock) carry the lock hash into the hash-chained journal. Enforcement cross-checks the lock file against the last journaled hash: a lock whose hash the journal never recorded is exactly the rewrite only a human acceptance may perform, and refuses. A successful `accept-changes` verifies the journal durably recorded the acceptance before returning ok.
5. **Legacy tolerance, never silent.** A run with no lock and no journaled hash for one (started before this mechanism, or never started) loads unchanged — `unlocked`. Every refusal names the condition and the human remedy.

## Consequences

- The plan's acceptance criteria become tamper-evident anchors that phase evidence is bound to; the run-state hash chain (WF-01) and the criteria lock compose: state records phase evidence, the lock pins what that evidence was measured against.
- `kit accept-changes` becomes the first human-only kit command; the audit's PORT-10 (human-command registry) grows from it rather than preceding it.
- Editing `plan.json` mid-run without acceptance bricks the run visibly (every phase refuses) instead of silently corrupting its meaning — the refusal message always names `kit accept-changes`.
- Honest limits, same class as WF-01: the digests are unkeyed; an attacker with file write access could recompute a lock AND re-chain the journal — but must also splice the persisted journal tail anchor, and `kit journal <id> --verify` exposes that. The lock is committed beside the plan, so git history adds another audit trail for `--preview` adjudication.
- Locks are per-feature committed artifacts; multi-feature workspaces lock independently.
