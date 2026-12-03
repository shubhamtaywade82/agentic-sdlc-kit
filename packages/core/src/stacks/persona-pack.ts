// packages/core/src/stacks/persona-pack.ts
//
// Cross-cutting persona pack: operator-persona-skills is the kit's first
// skills pack that is NOT bound to one stack. Its two skills are working
// personas — hyper-efficient-operator (execution-first delivery, planning,
// estimation, review etiquette, stakeholder communication) and
// operator-stoic-scientist (evidence-driven debugging, incident response,
// root-cause analysis, quantitative decisions).
//
// The personas are advisory by design (the pack's skill-pack.json declares
// routing.advisoryOnly): they shape HOW an agent works a stage — tone,
// discipline, communication — and never gate or alter deterministic SDLC
// phases, verification outcomes, execution permissions, or approvals.
// Stage recommendations therefore ADD a persona on top of the stack
// expertise; they never replace it.
//
// This module is data plus lookup helpers (no I/O) and imports only types
// from ./skills-pack.js (type-only imports are erased at emit time, so the
// runtime dependency stays one-directional: skills-pack -> persona-pack).

import type { SkillsPackSource, WorkflowStage } from './skills-pack.js';

export const OPERATOR_PERSONA_SKILLS_PACK: SkillsPackSource = {
  id: 'operator-persona-skills',
  name: 'Operator Persona Skills',
  description:
    'Two portable working personas that apply across every stack and stage: ' +
    'hyper-efficient-operator (execution-first delivery, planning, estimation, code review, ' +
    'and communication) and operator-stoic-scientist (evidence-driven debugging, incidents, ' +
    'root-cause analysis, and quantitative decisions). Advisory personas only: they shape ' +
    'working style and never gate or alter deterministic SDLC phases or verification outcomes.',
  repository: 'shubhamtaywade82/operator-persona-skills',
  url: 'https://github.com/shubhamtaywade82/operator-persona-skills',
  // Root-level layout: the skills sit at the repository root next to the
  // pack's README/CHANGELOG/LICENSE/skill-pack.json (unlike the skills/
  // subdirectory of the three stack packs).
  skillsPath: '.',
  skillCount: 2,
  categories: ['persona', 'execution', 'investigation', 'communication'],
  license: 'MIT',
  scope: 'cross-cutting',
};

/** Packs that apply to every kit stack instead of exactly one. */
export const CROSS_CUTTING_SKILLS_PACKS: readonly SkillsPackSource[] = [
  OPERATOR_PERSONA_SKILLS_PACK,
];

/**
 * Advisory persona per SDLC stage, routed with the personas' own activation
 * triggers (both SKILL.md files state the routing rule): execution and
 * communication stages work in the operator persona; investigation and
 * evidence stages (fix, verify) work in the scientist persona.
 */
const PERSONA_STAGE_SKILLS: Readonly<Record<WorkflowStage, readonly string[]>> = {
  requirements: ['hyper-efficient-operator'],
  spec: ['hyper-efficient-operator'],
  plan: ['hyper-efficient-operator'],
  tdd: ['hyper-efficient-operator'],
  verify: ['operator-stoic-scientist'],
  review: ['hyper-efficient-operator'],
  fix: ['operator-stoic-scientist'],
  refactor: ['hyper-efficient-operator'],
  release: ['hyper-efficient-operator'],
};

/** Advisory cross-cutting skills for a stage; empty for an unknown stage. */
export function crossCuttingSkillsForStage(stage: WorkflowStage): readonly string[] {
  return PERSONA_STAGE_SKILLS[stage] ?? [];
}
