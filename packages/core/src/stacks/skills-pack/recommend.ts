import { CROSS_CUTTING_SKILLS_PACKS } from '../persona-pack.js';
import { resolveStackPack } from '../stack-pack.js';
import type { SkillsPackSource } from './registry.js';
import { WORKFLOW_STAGES, type WorkflowStage } from './stages.js';
import { WORKFLOW_SKILLS } from './workflow-skills.js';

/**
 * Advisory skills the given cross-cutting pack contributes to a stage, read
 * from that pack's own registry entry. Empty for stack packs, stages the
 * pack does not cover, or an unknown stage — advisory data never gates.
 */
export function crossCuttingSkillsForStage(
  pack: SkillsPackSource,
  stage: WorkflowStage,
): readonly string[] {
  return pack.advisoryStageSkills?.[stage] ?? [];
}

/**
 * Stage-specific skill recommendations for a stack: the stack expertise plus
 * the advisory cross-cutting persona for that stage. Empty for unknown
 * stacks or stages; never gates any deterministic SDLC phase.
 */
export function recommendSkillsForStage(
  stackId: string,
  stage: WorkflowStage,
): readonly string[] {
  const stackSkills = WORKFLOW_SKILLS[stage]?.[stackId] ?? [];
  if (resolveStackPack(stackId) === undefined) return stackSkills;
  // Every cross-cutting pack appends its own advisory stage skills after the
  // stack expertise; they never replace or gate the stack mapping.
  const crossSkills = CROSS_CUTTING_SKILLS_PACKS.flatMap((pack) =>
    crossCuttingSkillsForStage(pack, stage),
  );
  return [...stackSkills, ...crossSkills];
}

/** Recommendations for every stage at once, ordered by WORKFLOW_STAGES. */
export function recommendSkillsByStage(
  stackId: string,
): Readonly<Record<WorkflowStage, readonly string[]>> {
  const result = {} as Record<WorkflowStage, readonly string[]>;
  for (const stage of WORKFLOW_STAGES) {
    result[stage] = recommendSkillsForStage(stackId, stage);
  }
  return result;
}
