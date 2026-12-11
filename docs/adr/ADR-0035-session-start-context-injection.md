# ADR-0035: Session-Start Context Injection

Status: accepted (2026-12-11)

## Context

Host installs write a *static* instruction file (SKILL.md/AGENTS.md
managed block) once; everything a session learns about the project's
live state, it learns by asking. The cursor-sdlc-kit synthesis (deep
audit §8, PORT-12) named the gap: cursor-kit's session-context.py
injected active lessons, open escalations, the loop briefing, and
tuning-due nudges at session start — the session began already knowing
what its state plane knew.

Two host facts shaped the design. First, the mods API's
`session.start` is observe-only: it cannot inject model context.
Second, the classic `SessionStart` command hook has exactly that
contract — exit 0 with plain stdout injects the text as context for
the model (unlike `Stop`, where plain stdout is ignored and only the
decision JSON is read).

## Decision

1. **The composer lives in core, not the plugin.**
   `packages/core/src/context/session-brief.ts` derives the brief
   from state surfaces the kit itself persists — nothing new is
   recorded for the brief's sake:
   - **loop briefing** → `listFeatureRunStates` +
     `computeNextAction` per active run (the same `kit next` protocol
     answer, ADR-0021: nextInvocation, blockingQuestions, recoveryHint,
     advisoryLessons), newest-updated first, capped at 5 runs;
   - **last verification** → `readLastVerify` (status + the record
     file's mtime; the report itself carries no timestamp);
   - **stop-gate record** (PORT-2) → attempts/passed/at — a failing
     record with repeated attempts is the kit's "open escalation";
   - **active lessons** → surfaced per run as the existing advisory
     `advisoryLessons` (constitution rules for the task's files);
     there is no separate global lesson injection (the protected
     lesson lifecycle is PORT-6 and has not landed);
   - **tuning-due nudges** → N/A today: the guarded self-tuning loop
     is PORT-7 and has not landed. Nothing is fabricated in their
     place.

2. **Fail-soft BY SECTION**: a corrupted run state or unreadable
   record degrades that section to a note in `notes`; the session
   still starts briefed with whatever is readable. Only an unreadable
   project directory errors the command.

3. **`kit context --session [--json]`** is the surface. The default
   file-scoped mode is unchanged. The rendered brief is bounded
   (4000 chars, capped at the tail — runs first, notes first to lose).

4. **`plugins/session-brief` ships the host wiring only**: a classic
   `SessionStart` command hook (`hooks/hooks.json`, exec form
   `kit context --session`, 60s bound) and pure policy functions over
   the hook contract (ADR-0015 policies/hooks split): inject only on
   exit 0 with non-empty plain stdout, cap independently, refuse a
   JSON blob (wrong-mode output must not become context), fail open
   everywhere. No register.ts: the mods API cannot inject.

## Consequences

- A Claude session's first prompt already knows the active runs, the
  next invocations, what blocks them, the last verification, and
  whether the last stop left the tree red — the cursor-kit loop
  opening, on the kit's own evidence-gated state plane.
- The brief is advisory and derived: injecting it repeatedly is
  harmless, and it grants no authority the on-demand commands don't.
- Hosts other than Claude Code get the same brief via
  `kit context --session` whenever they gain a session-start event;
  nothing in core is Claude-specific.
- PORT-6 (protected lessons) and PORT-7 (tuning nudges) will extend
  the composer's sources without changing its contract: the
  `SessionBrief` schema is versioned for that growth.
