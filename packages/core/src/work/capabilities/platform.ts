// packages/core/src/work/capabilities/platform.ts
//
// Kit commands and ecosystem components that a route's work kinds call for, and what is missing.

import type {
  CapabilityRef,
  EcosystemStatus,
  WorkKind,
  WorkKindScore,
} from '@agentic-sdlc-kit/contracts';

/** Kit commands that carry a kind of work; the Kit is the caller, so they are available. */
const KIT_COMMANDS: Partial<Record<WorkKind, readonly [string, string]>> = {
  feature: ['kit/feature', 'governed TDD run: kit feature <id> start, then kit next'],
  fix: ['kit/fix', 'governed regression-first run: kit fix <issue-id> start, then kit next'],
  review: ['kit/review', 'evidence-gated review: kit review start'],
  design: ['kit/validate-plan', 'checks a plan: schema, DAG, task references'],
  optimize: ['kit/verify', 'profile checks before and after the change'],
  refactor: ['kit/verify', 'profile checks after each structural step'],
  'ci-fix': ['kit/verify', 'reproduce the CI checks locally'],
};

const CODE_INTELLIGENCE_KINDS: ReadonlySet<WorkKind> = new Set<WorkKind>([
  'explore',
  'explain',
  'architecture-review',
  'debug',
  'refactor',
  'extend',
  'fix',
  'review',
  'design',
  'migrate',
]);

function present(ecosystem: EcosystemStatus | undefined, id: string): boolean {
  return ecosystem?.components.some((c) => c.id === id && c.present) ?? false;
}

/** The capabilities collected so far, each listed once, with the limitations that go with them. */
interface Collected {
  readonly capabilities: CapabilityRef[];
  readonly limitations: string[];
  readonly ids: Set<string>;
}

function add(c: Collected, ref: CapabilityRef): void {
  if (c.ids.has(ref.id)) return;
  c.ids.add(ref.id);
  c.capabilities.push(ref);
}

function addCommands(c: Collected, kinds: readonly WorkKindScore[]): void {
  for (const { kind } of kinds) {
    const cmd = KIT_COMMANDS[kind];
    if (cmd) add(c, { id: cmd[0], source: 'kit', kind: 'command', reason: cmd[1], available: true });
  }
}

function addCodeIntelligence(
  c: Collected,
  kinds: readonly WorkKindScore[],
  ecosystem: EcosystemStatus | undefined,
): void {
  if (!kinds.some((k) => CODE_INTELLIGENCE_KINDS.has(k.kind))) return;
  const available = present(ecosystem, 'code-intelligence');
  add(c, {
    id: 'kit/code-intelligence',
    source: 'kit',
    kind: 'tool',
    reason: 'kit_code_* tools: callers, execution paths and impact',
    available,
  });
  if (!available)
    c.limitations.push(
      'No code-intelligence provider is linked: trace with search and reading instead.',
    );
}

function addReviewTools(
  c: Collected,
  kinds: readonly WorkKindScore[],
  ecosystem: EcosystemStatus | undefined,
): void {
  if (!kinds.some((k) => k.kind === 'review' || k.kind === 'ci-fix')) return;
  add(c, {
    id: 'ecosystem/ci-agent',
    source: 'ecosystem',
    kind: 'tool',
    reason: 'PR review and CI failure diagnosis',
    available: present(ecosystem, 'ci-agent'),
  });
}

function addRelease(
  c: Collected,
  kinds: readonly WorkKindScore[],
  ecosystem: EcosystemStatus | undefined,
): void {
  if (!kinds.some((k) => k.kind === 'release')) return;
  add(c, {
    id: 'ecosystem/npm-release-kit',
    source: 'ecosystem',
    kind: 'workflow',
    reason: 'release authority for npm packages: build, publish, provenance',
    available: present(ecosystem, 'npm-release-kit'),
  });
}

/** Kit commands and ecosystem components for the route's kinds, with what is missing. */
export function platformCapabilities(
  kinds: readonly WorkKindScore[],
  ecosystem: EcosystemStatus | undefined,
): { capabilities: CapabilityRef[]; limitations: string[] } {
  const c: Collected = { capabilities: [], limitations: [], ids: new Set<string>() };
  addCommands(c, kinds);
  addCodeIntelligence(c, kinds, ecosystem);
  addReviewTools(c, kinds, ecosystem);
  addRelease(c, kinds, ecosystem);
  c.limitations.push(
    'Shared memory (agent-memory-kit) is not integrated yet (MEM-018, MEM-019 open): nothing is recalled across sessions.',
  );
  return { capabilities: c.capabilities, limitations: c.limitations };
}
