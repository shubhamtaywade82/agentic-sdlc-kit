// packages/core/src/stacks/skills-pack.ts
//
// Skills-pack registry: integrates the external agent-skills packs
// (ruby-agent-skills, node-agent-skills, react-agent-skills, and the
// cross-cutting operator-persona-skills pack) with the kit's stack packs
// (M14) and SDLC workflow stages.
//
// Each pack is a GitHub repository of Agent Skills in the open agentskills
// format: a `SKILL.md` with YAML frontmatter (name, description, license)
// per skill directory. The registry is pure data plus lookup functions — no
// I/O — so it stays inside the core architectural invariant (core imports
// only from contracts; besides intra-package lookups it imports nothing).
//
// It provides three things:
//   1. Pack sources: where each pack lives, its size, and its categories.
//   2. Stack mapping: which pack serves each kit stack id (M14 stack packs),
//      plus the cross-cutting packs that apply to every known stack.
//   3. Workflow mapping: which concrete skills an agent should load for each
//      SDLC stage (requirements, spec, plan, tdd, verify, review, fix,
//      refactor, release) on each mapped stack, so `kit skills recommend`
//      can point an agent at exactly the right expertise before it starts.

// Re-exported so the registry module stays the single surface for pack
// lookups (stacks/index.ts and the core package index re-export this file).
export { OPERATOR_PERSONA_SKILLS_PACK } from './persona-pack.js';
export * from './skills-pack/registry.js';
export { WORKFLOW_STAGES, type WorkflowStage } from './skills-pack/stages.js';
export {
  crossCuttingSkillsForStage,
  recommendSkillsByStage,
  recommendSkillsForStage,
} from './skills-pack/recommend.js';
