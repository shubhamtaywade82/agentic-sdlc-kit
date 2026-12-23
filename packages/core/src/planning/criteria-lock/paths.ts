// packages/core/src/planning/criteria-lock/paths.ts
//
// Where the lock lives: the committed `docs/plans/<featureId>/criteria-lock.json`,
// or beside an arbitrary plan directory for `kit validate-plan`.

import path from 'node:path';
import { assertSafeIdSegment } from '../../workflows/tdd-run-store.js';

export const LOCK_FILENAME = 'criteria-lock.json';

export function criteriaLockPath(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
  return path.join(projectRoot, 'docs', 'plans', featureId, LOCK_FILENAME);
}

/** The lock beside a plan directory (validate-plan may target arbitrary paths). */
export function criteriaLockPathInDir(planDir: string): string {
  return path.join(planDir, LOCK_FILENAME);
}
