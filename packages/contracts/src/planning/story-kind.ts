// packages/contracts/src/planning/story-kind.ts
//
// Story kinds with dynamic gate sets (PORT-9, from the cursor-kit
// synthesis; ADR-0041). The cursor kit learned that "not every story
// is new": a bugfix needs a root cause and a tight footprint, a
// behavior change must name the tests whose expectation changes, a
// refactor must prove checks pass before and after. One-size gates
// either strangle small stories or wave big ones through.
//
// The kit's version derives the gate set from the plan itself, which
// is already locked at grooming (PORT-1, ADR-0033): the kind is
// DECLARED on the plan (`storyKind`), the validator checks the kind's
// evidence requirements, and the same frozen set is reported at
// validation and enforced through the run — the criteria lock keeps
// the plan from being relaxed mid-story, so the gates cannot be
// either.
//
// Honest limits (ADR-0041): the kind is declared, not detected — a
// wrong kind selects lighter gates. The backstops are the existing
// ones: every kind keeps the TDD phase gates and the human at accept;
// bugfix keeps the reproduction-first rule; the near-clone gate
// (PORT-11) catches duplicates whatever the kind says.

import { z } from 'zod';

export const StoryKindSchema = z.enum([
  /** Nothing similar exists: new capability, new surface. */
  'feature',
  /** An existing behavior is wrong: fix the cause, not the symptom. */
  'bugfix',
  /** Existing business logic changes: expectations change with it. */
  'change',
  /** Structure moves, behavior must not: checks pass before AND after. */
  'refactor',
  /** Small or mechanical: config, docs, data, scripts. */
  'chore',
]);
export type StoryKind = z.infer<typeof StoryKindSchema>;

/**
 * Per-kind evidence requirements. Fixed policy (ADR-0041), the same
 * numbers the cursor kit ships: these are starting defaults, not
 * tuned facts; a project changes them in its profile, not ad hoc.
 */
export const STORY_KIND_RULES: Readonly<
  Record<StoryKind, {
    /** Max likelyFiles across the plan's tasks (footprint ceiling). */
    readonly maxLikelyFiles: number;
    /** Max tasks the plan may carry for this kind. */
    readonly maxTasks: number;
    /** bugfix: the plan must carry a root-cause note (>= 60 chars). */
    readonly requiresRootCause: boolean;
    /** change: tests whose expectation changes must be listed. */
    readonly requiresTestsToChange: boolean;
    /** refactor: full-suite verification both before and after. */
    readonly requiresBeforeAfterChecks: boolean;
    /** What the reviewer reads when this kind's gate fires. */
    readonly gateNote: string;
  }>
> = {
  feature: {
    maxLikelyFiles: 40,
    maxTasks: 12,
    requiresRootCause: false,
    requiresTestsToChange: false,
    requiresBeforeAfterChecks: false,
    gateNote: 'A feature needs no extra evidence beyond the locked criteria; the TDD phase gates carry the proof.',
  },
  bugfix: {
    maxLikelyFiles: 8,
    maxTasks: 4,
    requiresRootCause: true,
    requiresTestsToChange: false,
    requiresBeforeAfterChecks: false,
    gateNote: 'A bugfix reproduces first (red IS the reproduction), fixes the cause, and stays narrow: at most 8 likely files, at most 1 new production file, and a root-cause note on the plan.',
  },
  change: {
    maxLikelyFiles: 16,
    maxTasks: 8,
    requiresRootCause: false,
    requiresTestsToChange: true,
    requiresBeforeAfterChecks: false,
    gateNote: 'A change alters expectations: every test whose expectation changes must be listed in testsToChange, or the phase gates will treat its edit as tampering.',
  },
  refactor: {
    maxLikelyFiles: 24,
    maxTasks: 8,
    requiresRootCause: false,
    requiresTestsToChange: false,
    requiresBeforeAfterChecks: true,
    gateNote: 'A refactor must prove checks pass BEFORE the move as well as after; the first red cannot be "the tests fail because the code moved".',
  },
  chore: {
    maxLikelyFiles: 6,
    maxTasks: 3,
    requiresRootCause: false,
    requiresTestsToChange: false,
    requiresBeforeAfterChecks: false,
    gateNote: 'A chore is small or mechanical; anything that outgrows these caps is not a chore — re-declare the kind.',
  },
};

/** The kind-scoped evidence a plan may carry (all optional fields; absence is checked per kind). */
export const StoryKindPlanFieldsSchema = z.object({
  /** Declared by the planning skill from evidence of what exists (PORT-8's module cards make this honest). */
  storyKind: StoryKindSchema,
  /** bugfix: root cause analysis (>= 60 chars). Why the defect exists, not what it does. */
  rootCause: z.string().min(1).optional(),
  /** change: existing tests whose expectation this story legitimately changes. */
  testsToChange: z.array(z.string().min(1)).optional(),
  /** refactor: the passing verification before the move (a report id or command + status). */
  checksBefore: z.string().min(1).optional(),
});

export type StoryKindPlanFields = z.infer<typeof StoryKindPlanFieldsSchema>;

/** One gate finding at plan validation: what fires, why, and where the evidence belongs. */
export const StoryKindGateFindingSchema = z.object({
  gate: z.enum(['footprint', 'tasks', 'root-cause', 'tests-to-change', 'before-after-checks']),
  kind: StoryKindSchema,
  /** The fixed sentence the reviewer reads (from STORY_KIND_RULES.gateNote or the specific breach). */
  message: z.string().min(1),
});
export type StoryKindGateFinding = z.infer<typeof StoryKindGateFindingSchema>;
