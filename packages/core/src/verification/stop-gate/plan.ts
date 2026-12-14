// packages/core/src/verification/stop-gate/plan.ts
//
// Which categories and exact commands the gate runs for a profile.

import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { STOP_GATE_CATEGORIES, type StopGateCategory } from './types.js';

/** One planned check: its category and the exact argv to run. */
export interface PlannedCommand {
  category: StopGateCategory;
  command: readonly string[];
}

/** Categories the gate runs: the three defaults, plus build when opted in. */
export function stopGateCategories(profile: ProjectProfile): StopGateCategory[] {
  const cats: StopGateCategory[] = [...STOP_GATE_CATEGORIES];
  if (profile.stopGate?.build === true) cats.push('build');
  return cats;
}

/** The exact commands the gate would run, in order — also the fingerprint input. */
export function stopGateCommands(profile: ProjectProfile): ReadonlyArray<PlannedCommand> {
  const out: PlannedCommand[] = [];
  for (const category of stopGateCategories(profile)) {
    for (const cmd of profile.commands[category] ?? []) {
      out.push({ category, command: cmd });
    }
  }
  return out;
}
