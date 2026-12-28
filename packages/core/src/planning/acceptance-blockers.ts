// What stops the kit from accepting changed criteria by itself (ADR-0062): a change to what the checks run.
// The profile holds the gate settings and each task's plan holds its verification command, so a change to
// either is the user's to see. When the two cannot be compared, that counts as a change.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ImplementationPlanSchema } from '@agentic-sdlc-kit/contracts';
import { readAtBase } from '../approval/evidence.js';
import { readBaseline } from './control-baseline.js';
import { currentControlDigests } from './control-digests.js';

/** Each task's verification command, as one comparable string, or null when the plan cannot be read. */
function commandsOf(text: string): string | null {
  const parsed = ImplementationPlanSchema.safeParse(JSON.parse(text));
  if (!parsed.success) return null;
  return JSON.stringify(parsed.data.tasks.map((task) => [task.id, task.verification]));
}

const exists = (file: string): Promise<boolean> => fs.access(file).then(() => true, () => false);

async function commandsChanged(projectRoot: string, featureId: string): Promise<boolean> {
  const dir = `docs/plans/${featureId}`;
  if (await exists(path.join(projectRoot, dir, 'PLAN.md'))) return true;
  try {
    const committed = await readAtBase(projectRoot, `${dir}/plan.json`);
    if (committed === null) return true;
    const before = commandsOf(committed.toString('utf8'));
    const now = commandsOf(await fs.readFile(path.join(projectRoot, dir, 'plan.json'), 'utf8'));
    return before === null || before !== now;
  } catch {
    return true;
  }
}

async function profileChanged(projectRoot: string, featureId: string): Promise<boolean> {
  const baseline = await readBaseline(projectRoot, featureId);
  if (!baseline.ok) return true;
  const { pins, started } = baseline.value;
  if (pins === undefined) return started;
  const current = await currentControlDigests(projectRoot, featureId);
  return !current.ok || current.value.profile !== pins.profile;
}

export async function acceptanceBlockers(projectRoot: string, featureId: string): Promise<string[]> {
  const blockers: string[] = [];
  if (await commandsChanged(projectRoot, featureId)) {
    blockers.push('the verification commands differ from the base branch, or cannot be compared');
  }
  if (await profileChanged(projectRoot, featureId)) blockers.push('the project profile, which sets the gates, changed');
  return blockers;
}
