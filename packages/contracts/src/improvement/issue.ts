// packages/contracts/src/improvement/issue.ts
//
// Project-target issues (ADR-0028 §8). Findings of one rule in one file form one group, and one
// group is one GitHub issue. The key is derived from rule and path only, so it survives line moves
// and never carries the matched value; it is the duplicate-detection token in the issue body.

import { z } from 'zod';
import {
  FINDING_SCHEMA_VERSION,
  FindingSeveritySchema,
  RepoPathSchema,
  RuleIdSchema,
} from './finding.js';

export const IssueKeySchema = z.string().regex(/^[0-9a-f]{16}$/);

export const FindingLocationSchema = z
  .object({ line: z.number().int().positive(), column: z.number().int().positive() })
  .strict();

export const FindingGroupSchema = z
  .object({
    schemaVersion: z.literal(FINDING_SCHEMA_VERSION),
    key: IssueKeySchema,
    rule: RuleIdSchema,
    severity: FindingSeveritySchema,
    path: RepoPathSchema,
    count: z.number().int().positive(),
    locations: z.array(FindingLocationSchema).min(1),
  })
  .strict();
export type FindingGroup = z.infer<typeof FindingGroupSchema>;
