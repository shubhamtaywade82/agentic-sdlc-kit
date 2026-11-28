// packages/contracts/src/learning/learning-event.ts
//
// One privacy-safe outcome of a workflow run (platform roadmap Phase 6). The schema is strict and
// carries no free text: only enumerations, identifiers, repository-relative paths and counts. A
// prompt, a model reply, a source excerpt or a log line cannot be represented, so it cannot be
// stored by accident.

import { z } from 'zod';
import { isRepoRelativePath } from '../constitution/rule.js';

export const LEARNING_EVENT_SCHEMA_VERSION = 1 as const;

const KEBAB = /^[a-z][a-z0-9-]*$/;
const RULE_ID = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*-\d{3}$/;
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/;
const repoPath = z.string().min(1).max(512).refine(isRepoRelativePath, 'path must be repository-relative');

export const LearningTaskTypeSchema = z.enum(['feature', 'fix', 'refactor', 'review', 'verify']);
export const LearningOutcomeSchema = z.enum(['passed', 'failed', 'blocked', 'cancelled']);

export const LearningEventSchema = z
  .object({
    schemaVersion: z.literal(LEARNING_EVENT_SCHEMA_VERSION),
    id: z.string().regex(RUN_ID),
    occurredAt: z.string().datetime(),
    runId: z.string().regex(RUN_ID),
    taskType: LearningTaskTypeSchema,
    outcome: LearningOutcomeSchema,
    stacks: z.array(z.string().regex(KEBAB)).max(10),
    affectedFiles: z.array(repoPath).max(200),
    ruleViolations: z.array(z.object({ ruleId: z.string().regex(RULE_ID), path: repoPath }).strict()).max(200),
    verification: z
      .object({
        passed: z.number().int().nonnegative(),
        failed: z.number().int().nonnegative(),
        skipped: z.number().int().nonnegative(),
      })
      .strict(),
    durationMs: z.number().int().nonnegative(),
  })
  .strict();
export type LearningEvent = z.infer<typeof LearningEventSchema>;
