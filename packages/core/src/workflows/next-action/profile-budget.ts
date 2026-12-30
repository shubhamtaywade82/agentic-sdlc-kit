// packages/core/src/workflows/next-action/profile-budget.ts
// Run-budget inputs for the protocol answer.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { NextActionBudget, ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { parseProfileYaml } from '../../project-profile/index.js';
import type { TddPhase, TddStepRecord } from '../../tdd/cycle.js';
import { computeBudget } from '../budget.js';
import type { NextActionOptions } from './types.js';

/**
 * Read the profile for the run-budget ceiling. Soft on purpose: a missing
 * or invalid profile yields null and the budget falls back to the default
 * 120-minute ceiling — the profile problems are the phase commands' to
 * fail closed on, not the protocol answer's.
 */
export async function readProfileForBudget(projectRoot: string): Promise<ProjectProfile | null> {
  try {
    const yaml = await fs.readFile(path.join(projectRoot, '.ai-kit', 'project.yml'), 'utf8');
    const parsed = parseProfileYaml(yaml);
    return parsed.ok ? parsed.value : null;
  } catch {
    return null;
  }
}

// PORT-4: budget ceilings ride with the protocol answer. Absent when the
// journal cannot establish a start time (honest) — never a zero guess.
export async function budgetFor(
  scope: Pick<NextActionOptions, 'projectRoot' | 'featureId'>,
  profile: ProjectProfile | null,
  records: readonly TddStepRecord[] | null,
  phase: TddPhase | null,
): Promise<NextActionBudget | null> {
  return computeBudget(scope.projectRoot, scope.featureId, profile, records, phase);
}

/**
 * True once the run has used its whole wall-clock budget. A run whose elapsed
 * time cannot be established is not called exhausted: the attempt limit still
 * bounds it.
 */
export async function runBudgetExhausted(projectRoot: string, featureId: string): Promise<boolean> {
  const profile = await readProfileForBudget(projectRoot);
  const budget = await budgetFor({ projectRoot, featureId }, profile, null, null);
  return budget !== null && budget.usedRatio >= 1;
}
