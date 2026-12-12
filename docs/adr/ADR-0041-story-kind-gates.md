# ADR-0041: Story Kinds with Dynamic Gate Sets

Status: accepted (2026-12-12)

## Context

PORT-9 of the cursor-sdlc-kit synthesis. The cursor kit's §2 finding
was that one gate set for every story either strangles small stories
or waves big ones through: a bugfix that needs a root cause and an
8-file ceiling gets the same treatment as a feature that needs
neither. The kit had all the machinery — the locked plan (PORT-1,
ADR-0033), the phase gates, the verification targeting (WF-02) — but
no notion of what *kind* of story a plan is, so every gate applied to
every plan.

## Decision

1. **The kind is declared on the plan** (`storyKind`: feature | bugfix
   | change | refactor | chore), with optional evidence fields per
   kind (`rootCause`, `testsToChange`, `checksBefore`). The fields are
   optional in the schema so pre-kind plans stay valid; the VALIDATOR
   enforces the evidence when the kind is declared. Declaring is the
   planning skill's job, from evidence of what exists (PORT-8's module
   cards make that honest).

2. **One gate function, one frozen table** —
   `evaluateStoryKindGates` reads `STORY_KIND_RULES` (fixed starting
   numbers: footprint caps 8/16/24/6/40 likely files, task caps 4/8/
   8/3/12, bugfix root-cause 60-char floor, change requires
   testsToChange, refactor requires checksBefore). `validatePlan` runs
   it; findings fail validation with the gate's message. The same
   call serves any future consumer, so two surfaces cannot disagree.

3. **The footprint is the union of likelyFiles across tasks** — a file
   two tasks touch counts once. That is the honest blast radius; a
   per-task cap would let a 4-task bugfix triple-dip.

4. **The gates cannot be relaxed mid-story**: the criteria lock
   already freezes the plan at grooming (PORT-1); re-declaring the
   kind means re-locking, which is the human-only `accept-changes`
   path. Dynamic gates frozen at grooming is exactly the cursor kit's
   rule, and the kit's existing machinery enforces it.

5. **The messages say what to do**: a plan that outgrows its kind is
   told to re-declare the kind, not handed a bare count. A bugfix
   without a root cause gets the classic failure named — fixing a
   symptom without the cause. A refactor without `checksBefore` gets
   the reason: "the tests fail because the code moved" is not a red.

## Consequences

- Small-story friction drops without weakening the big-story proof:
  the chore/bugfix caps are ceilings, and the TDD phase gates plus the
  human at accept apply to every kind unchanged.
- The honest limit is the declared kind: a wrong kind selects lighter
  gates. The backstops are the existing ones — the near-clone gate
  (PORT-11) catches duplicates whatever the kind says, and the
  reviewer/human see the frozen gate summary at validation.
- The numbers are starting defaults, named as such (the cursor kit
  says the same); a project with different history tunes them in its
  profile — not ad hoc per story.
- Pre-kind plans are unaffected: no `storyKind`, no kind gates, one
  honest summary line saying so.
