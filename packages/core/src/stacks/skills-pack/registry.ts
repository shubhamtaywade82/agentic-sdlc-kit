import { CROSS_CUTTING_SKILLS_PACKS, OPERATOR_PERSONA_SKILLS_PACK } from '../persona-pack.js';
import { resolveStackPack } from '../stack-pack.js';
import type { WorkflowStage } from './stages.js';

/** How a pack attaches to kit stacks: one mapped stack, or all of them. */
export type SkillsPackScope = 'stack' | 'cross-cutting';

export interface SkillsPackSource {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** GitHub repository as "owner/repo". */
  readonly repository: string;
  /** Canonical repository URL. */
  readonly url: string;
  /** Directory inside the repository that holds the skills. */
  readonly skillsPath: string;
  /** Number of skills (directories containing SKILL.md); per-pack measurement dates in docs. */
  readonly skillCount: number;
  /** Coarse content categories, derived from skill-name prefixes. */
  readonly categories: readonly string[];
  readonly license: string;
  /** Stack packs serve mapped stacks; cross-cutting packs serve every known stack. */
  readonly scope: SkillsPackScope;
  /**
   * Advisory skills a cross-cutting pack contributes per SDLC stage — the
   * pack's own per-stage map, so show/recommend output can never drift from
   * the pack being rendered. Stack packs stay undefined: their per-stage
   * expertise lives in WORKFLOW_SKILLS keyed by stack.
   */
  readonly advisoryStageSkills?: Readonly<Record<WorkflowStage, readonly string[]>>;
}

export const RUBY_SKILLS_PACK: SkillsPackSource = {
  id: 'ruby-agent-skills',
  name: 'Ruby Agent Skills',
  description:
    'Rails and Ruby engineering expertise: 50 rails-* framework skills, 28 ruby-* language ' +
    'skills, the planning-* spec/ticket workflow family, code review, RuboCop, and the ' +
    'stack-minimality audit family.',
  repository: 'shubhamtaywade82/ruby-agent-skills',
  url: 'https://github.com/shubhamtaywade82/ruby-agent-skills',
  skillsPath: 'skills',
  skillCount: 104,
  categories: ['rails', 'ruby', 'planning', 'code-review', 'rubocop', 'stack-minimality'],
  license: 'MIT',
  scope: 'stack',
};

export const NODE_SKILLS_PACK: SkillsPackSource = {
  id: 'node-agent-skills',
  name: 'Node.js Agent Skills',
  description:
    'Node.js and TypeScript backend engineering expertise: runtime foundations, API and HTTP ' +
    'engineering, data and messaging patterns, security, observability, reliability, operations, ' +
    'and the node-agent-* process family (safety, handoff, recovery, verification).',
  repository: 'shubhamtaywade82/node-agent-skills',
  url: 'https://github.com/shubhamtaywade82/node-agent-skills',
  skillsPath: 'skills',
  skillCount: 322,
  categories: [
    'runtime',
    'architecture',
    'api',
    'data',
    'security',
    'testing',
    'observability',
    'resilience',
    'operations',
    'agent-process',
  ],
  license: 'MIT',
  scope: 'stack',
};

export const REACT_SKILLS_PACK: SkillsPackSource = {
  id: 'react-agent-skills',
  name: 'React Agent Skills',
  description:
    'React and frontend engineering expertise: component and hooks engineering, state and data ' +
    'fetching libraries (Redux, TanStack, Zustand, Apollo), routing, styling, accessibility, ' +
    'performance, testing tooling, plus frontend-* platform skills and deployment targets.',
  repository: 'shubhamtaywade82/react-agent-skills',
  url: 'https://github.com/shubhamtaywade82/react-agent-skills',
  skillsPath: 'skills',
  skillCount: 129,
  categories: [
    'react',
    'frontend',
    'typescript',
    'state-and-data',
    'testing',
    'tooling',
    'deployment',
    'agent-process',
  ],
  license: 'MIT',
  scope: 'stack',
};

const SKILLS_PACKS: ReadonlyMap<string, SkillsPackSource> = new Map([
  [RUBY_SKILLS_PACK.id, RUBY_SKILLS_PACK],
  [NODE_SKILLS_PACK.id, NODE_SKILLS_PACK],
  [REACT_SKILLS_PACK.id, REACT_SKILLS_PACK],
  [OPERATOR_PERSONA_SKILLS_PACK.id, OPERATOR_PERSONA_SKILLS_PACK],
]);

/**
 * Kit stack id -> default (stack-scoped) skills pack id. Mirrors the M14
 * stack packs: `node-typescript` and `react-typescript` and the Ruby family
 * map to their language packs; python and go have no published language pack
 * yet and stay absent (the cross-cutting persona pack still serves them).
 */
const STACK_TO_PACK: ReadonlyMap<string, string> = new Map([
  ['node-typescript', NODE_SKILLS_PACK.id],
  ['react-typescript', REACT_SKILLS_PACK.id],
  ['ruby-rails', RUBY_SKILLS_PACK.id],
  ['ruby', RUBY_SKILLS_PACK.id],
]);

export function resolveSkillsPack(id: string): SkillsPackSource | undefined {
  return SKILLS_PACKS.get(id);
}

export function listSkillsPacks(): SkillsPackSource[] {
  return Array.from(SKILLS_PACKS.values());
}

/**
 * All packs whose content applies to the given kit stack id: the stack's
 * language pack (when one is published) plus every cross-cutting pack.
 * Unknown stack ids map to no packs; python and go get the cross-cutting
 * packs only.
 */
export function skillsPacksForStack(stackId: string): SkillsPackSource[] {
  if (resolveStackPack(stackId) === undefined) return [];
  const packId = STACK_TO_PACK.get(stackId);
  const packs = packId ? [SKILLS_PACKS.get(packId)!] : [];
  return [...packs, ...CROSS_CUTTING_SKILLS_PACKS];
}

/** The default (stack-scoped) pack for a stack, or undefined when none is published. */
export function defaultSkillsPackForStack(stackId: string): SkillsPackSource | undefined {
  // Same unknown-stack gate as skillsPacksForStack: the stack registry is the
  // single authority on which stack ids exist, so the two lookups cannot
  // drift — a STACK_TO_PACK key absent from the registry serves no pack at
  // all instead of diverging between the two functions.
  if (resolveStackPack(stackId) === undefined) return undefined;
  const packId = STACK_TO_PACK.get(stackId);
  return packId ? SKILLS_PACKS.get(packId) : undefined;
}
