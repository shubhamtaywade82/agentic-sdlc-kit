# ADR-0039: Guarded Self-Tuning Loop

Status: accepted (2026-12-12)

## Context

PORT-7 of the cursor-sdlc-kit synthesis, the last of the three
ADR-0035 §4 brief growth points. The cursor kit's `tune.py` gave the
kit a self-improvement loop with a hard trust boundary: measure from
its own audit data, find drift against deterministic thresholds,
propose changes — and a human decides every one. The kit had the
audit surface (the hash-chained journal, ADR-0020) and the lifecycle
precedent (lesson graduation on bench deltas, ADR-0030; the protected
lesson lifecycle, ADR-0038) but no measurement of its *own TDD loops*.

What the journal already records made the port natural: every phase
attempt (`phase.recorded/rejected/failed` with classification),
test-strength outcomes (`strength.recorded`), review lifecycle events,
and completions (`workflow.finalized`) — all redacted, all
tamper-evident. The analyzer needed no new recording: the metrics are
arithmetic over events that already exist, which is the only honest
way to measure the kit (a metric the kit could not reproduce from its
own journal would be unverifiable).

## Decision

1. **Measure → find → propose → (human decides) → apply → evaluate →
   (human decides) → keep/revert.** `kit tune analyze` derives the
   metric table from completed runs' journals (attempts per task,
   first-pass rate, green failures, Red rejections, review loops,
   blocked rate, strength failures) and runs a FIXED rule table
   (R-ATTEMPTS…R-STRENGTH): thresholds are explicit numbers in the
   contracts, findings carry their evidence lines, and nothing below
   the noise floor (`min_runs_for_findings`, 3 completed runs) is a
   finding. Findings are deterministic: the same journals always
   produce the same findings — never a model opinion.

2. **Proposals are additive only.** `kit tune propose` creates at most
   `--max` (default 3) proposals per cycle, skipping rules that
   already have an open proposal. A proposal is a finding plus the
   concrete change to consider; nothing in the kit reads thresholds
   from a proposal. Proposed ≠ applied.

3. **Every decision is human-only and journaled** (ADR-0021 declared
   actor, exit 3 for agent hosts; `tuning.applied/rejected/kept/
   reverted` on the `kit-tuning` journal chain). Apply requires `--ref`
   (the PR/commit where the change landed) and snapshots the current
   metrics as the evaluation **baseline**. **One applied change at a
   time**: apply refuses while another proposal is applied and
   unevaluated, so an effect can be attributed. Reject requires a
   reason. Keep requires a usable evaluation (or `--force`). Revert
   requires the ref that undid the change; reverted proposals are
   closed, never deleted — the ledger is history.
   *Dated note (2026-12-26):* an agent may now reject and revert, and the
   journal names it. Apply and keep stay human. See ADR-0060 Amendment 4.

4. **Evaluate compares, guardrails veto.** `kit tune evaluate`
   recomputes the metric table and compares the proposal's metric
   against its baseline: `improved`/`neutral`/`worse` by the
   improvement threshold, or `regressed quality` when the QUALITY
   GUARDRAILS breach — a first-pass drop past `max_first_pass_drop_pts`
   (15 points) or a review-loop increase past
   `max_review_loops_increase_pct` (25%). A guardrail breach overrides
   an improvement: speed bought with quality is a regression. Evaluate
   is agent-callable — it only computes and stores the verdict; a human
   still keeps or reverts.

5. **The session brief carries the nudge** (ADR-0035 §4's reserved
   slot, now filled): proposals awaiting a human decision (capped at
   5) and the one applied change awaiting evaluation, composed
   fail-soft like every other brief section.

## Consequences

- The kit can now say "your loops look like this, and this one is
  drifting" from data nobody could have faked cheaply — but it cannot
  act on its own diagnosis, and its proposals expire harmlessly
  (proposed never changes behavior).
- The blocked-task metric separates *slow* from *stuck*: a phase slot
  that eventually advanced is slow; only a slot at the recovery
  ceiling (3 attempts) that never passed counts as blocked.
- The thresholds are starting guesses, named as such; projects tune
  them per profile. Small samples are noise, and the analyzer refuses
  to find findings below the floor instead of guessing.
- The metrics measure the KIT's loops (attempts, rejections, review
  cycles), not the product's quality; conflating the two is the
  classic self-tuning failure, and the guardrails exist to keep the
  distinction.
- Honest limit: the human gate is a declaration (ADR-0021), and the
  evaluate verdict is sample arithmetic — `neutral` on three runs is
  not proof of safety. The ledger keeps the history so a later
  evaluation can be re-run with more data.
