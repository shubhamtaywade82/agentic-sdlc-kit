// packages/core/src/work/adopt-existing-work.ts
//
// Universal work orchestration — existing work adoption.
//
// When the developer asks to "continue" or "improve" something that
// already has a spec, plan, or feature run, the system adopts that
// existing work rather than starting from scratch. This is the
// "preserve existing work" principle from ADR-0053.
//
// The function takes discovered existing work and produces:
// - A summary of what was adopted
// - Tasks that incorporate existing artifacts
// - Limitations about what couldn't be adopted

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { WorkTask } from '@agentic-sdlc-kit/contracts';
import { discoverExistingWork } from './existing-work.js';

export interface AdoptedWork {
  /** The feature run ID if an existing run was found. */
  readonly featureRunId: string | null;
  /** Existing spec paths that were adopted. */
  readonly adoptedSpecs: string[];
  /** Existing plan paths that were adopted. */
  readonly adoptedPlans: string[];
  /** Existing ADR paths that were adopted. */
  readonly adoptedAdrs: string[];
  /** Tasks derived from existing plans. */
  readonly adoptedTasks: WorkTask[];
  /** What was adopted (human-readable). */
  readonly summary: string;
  /** What could not be adopted (limitations). */
  readonly limitations: string[];
}

/**
 * Try to read a JSON file; return null on any error.
 */
async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Adopt existing work from discovered artifacts.
 *
 * Reads existing specs and plans to extract acceptance criteria and
 * tasks. Never discards existing work — if it can't be adopted, it's
 * recorded as a limitation.
 */
export async function adoptExistingWork(
  projectRoot: string,
): Promise<AdoptedWork> {
  const existing = await discoverExistingWork(projectRoot);

  const adoptedSpecs: string[] = [];
  const adoptedPlans: string[] = [];
  const adoptedAdrs: string[] = [];
  const adoptedTasks: WorkTask[] = [];
  const limitations: string[] = [];
  let featureRunId: string | null = null;

  // Adopt feature runs
  if (existing.featureRuns.length > 0) {
    // Use the most recent feature run (last in sorted order)
    const latestRun = existing.featureRuns[existing.featureRuns.length - 1];
    if (latestRun) {
      featureRunId = latestRun.id.replace(/^run-/, '');
    }
  }

  // Adopt specs — extract acceptance criteria if possible
  for (const spec of existing.specs) {
    const fullPath = path.join(projectRoot, spec.path);
    try {
      const content = await fs.readFile(fullPath, 'utf8');
      adoptedSpecs.push(spec.path);
      // Extract acceptance criteria from spec (look for "- [ ]" or "- [x]" patterns)
      const criteria = extractAcceptanceCriteria(content);
      if (criteria.length > 0) {
        // Create a task from the spec
        adoptedTasks.push({
          id: `task-from-${spec.id}`,
          description: `Implement: ${spec.path}`,
          kind: 'feature',
          acceptanceCriteria: criteria,
          dependencies: [],
          likelyFiles: [],
          estimatedScope: 'm',
          risk: 'low',
          verification: { command: [], expectedStatus: 'passed' },
          requiresApproval: false,
          status: 'pending',
        });
      }
    } catch {
      limitations.push(`Could not read spec: ${spec.path}`);
    }
  }

  // Adopt plans — extract tasks if possible
  for (const plan of existing.plans) {
    const fullPath = path.join(projectRoot, plan.path);
    const planData = await readJsonSafe<{ tasks?: WorkTask[] }>(fullPath);
    if (planData?.tasks && Array.isArray(planData.tasks)) {
      adoptedPlans.push(plan.path);
      for (const task of planData.tasks) {
        // Avoid duplicating tasks already from specs
        if (!adoptedTasks.some((t) => t.id === task.id)) {
          adoptedTasks.push(task);
        }
      }
    } else {
      limitations.push(`Could not parse plan: ${plan.path}`);
    }
  }

  // Adopt ADRs
  for (const adr of existing.adrs) {
    adoptedAdrs.push(adr.path);
  }

  // Build summary
  const parts: string[] = [];
  if (featureRunId) parts.push(`feature run ${featureRunId}`);
  if (adoptedSpecs.length > 0) parts.push(`${adoptedSpecs.length} spec(s)`);
  if (adoptedPlans.length > 0) parts.push(`${adoptedPlans.length} plan(s)`);
  if (adoptedAdrs.length > 0) parts.push(`${adoptedAdrs.length} ADR(s)`);
  if (adoptedTasks.length > 0) parts.push(`${adoptedTasks.length} task(s)`);

  const summary = parts.length > 0
    ? `Adopted existing work: ${parts.join(', ')}`
    : 'No existing work to adopt';

  return {
    featureRunId,
    adoptedSpecs,
    adoptedPlans,
    adoptedAdrs,
    adoptedTasks,
    summary,
    limitations,
  };
}

/**
 * Extract acceptance criteria from a spec file.
 * Looks for checkbox patterns (- [ ] or - [x]) and "Acceptance Criteria" sections.
 */
function extractAcceptanceCriteria(content: string): string[] {
  const criteria: string[] = [];
  const lines = content.split('\n');
  let inAcceptanceSection = false;

  for (const line of lines) {
    const trimmed = line.trim();

    // Detect acceptance criteria section
    if (/^#+\s*acceptance/i.test(trimmed)) {
      inAcceptanceSection = true;
      continue;
    }
    if (/^#+\s/.test(trimmed) && inAcceptanceSection) {
      inAcceptanceSection = false;
    }

    // Extract checkbox items
    const checkboxMatch = trimmed.match(/^-\s*\[[ xX]\]\s*(.+)$/);
    if (checkboxMatch?.[1]) {
      criteria.push(checkboxMatch[1].trim());
    }

    // Extract numbered items in acceptance section
    if (inAcceptanceSection) {
      const numberedMatch = trimmed.match(/^\d+\.\s*(.+)$/);
      if (numberedMatch?.[1]) {
        criteria.push(numberedMatch[1].trim());
      }
    }
  }

  return criteria;
}
