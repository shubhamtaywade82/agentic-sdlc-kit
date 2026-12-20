// packages/core/src/project-profile/profiles.ts
//
// Curated project profile catalog (ADR-ECO-006 / plan D2, KIT-002).
//
// A catalog entry pairs a project kind with the stacks it applies to and
// the verification/release concerns the profile carries. `kit init`
// proposes a profile with `proposeProfileForScan`; the proposal is always
// shown to the user for confirmation and never silently applied.
//
// Status rule (plan D2): a profile is `supported` only once a real fixture
// or consumer repository passes onboarding and verification with it. Until
// then it is `proposed`. `generic` is supported because it describes the
// Kit's existing read-only discovery behaviour for unrecognized projects.

import type { ProjectKind, ReleaseChannel, RepositoryScan } from '@agentic-sdlc-kit/contracts';

export const PROFILE_IDS = [
  'node-typescript-sdk',
  'ruby-gem',
  'rails-app',
  'rails-api',
  'nextjs-workbench',
  'trading-app-node',
  'trading-app-ruby',
  'agent-runtime-ts',
  'agent-runtime-ruby',
  'monorepo',
  'generic',
] as const;
export type ProfileId = (typeof PROFILE_IDS)[number];

export type ProfileStatus = 'supported' | 'proposed';

export interface ProfileDefinition {
  readonly id: ProfileId;
  readonly kind: ProjectKind;
  readonly stacks: readonly string[];
  readonly release: ReleaseChannel;
  readonly summary: string;
  /** Verification and release concerns surfaced by `kit init` (plan D2). */
  readonly concerns: readonly string[];
  /** Registry names of the plan's example consumers (docs only). */
  readonly exampleConsumers: readonly string[];
  readonly status: ProfileStatus;
}

export const PROFILE_CATALOG: readonly ProfileDefinition[] = [
  {
    id: 'node-typescript-sdk',
    kind: 'library',
    stacks: ['node-typescript'],
    release: 'npm',
    summary: 'Published TypeScript SDK or library.',
    concerns: [
      'unit and integration tests',
      'typecheck and lint',
      'build',
      'packed tarball install smoke',
      'API compatibility checks',
      'npm release gates via npm-release-kit',
    ],
    exampleConsumers: ['binance-sdk', 'coindcx-sdk', 'dhanhq-sdk', 'contractful-ts', 'pine-ts'],
    status: 'supported',
  },
  {
    id: 'ruby-gem',
    kind: 'ruby-gem',
    stacks: ['ruby'],
    release: 'rubygems',
    summary: 'Published Ruby gem.',
    concerns: [
      'RSpec/Minitest',
      'RuboCop when configured',
      'bundle-audit',
      'gem build and metadata validation',
      'clean local install/require smoke',
      'RubyGems release contract',
    ],
    exampleConsumers: ['agent-runtime', 'ollama-client'],
    status: 'supported',
  },
  {
    id: 'rails-app',
    kind: 'application',
    stacks: ['ruby-rails'],
    release: 'internal',
    summary: 'Rails application.',
    concerns: [
      'RSpec',
      'RuboCop when configured',
      'database/schema/migration checks',
      'security checks',
      'service-level integration tests',
      'deployment policy',
    ],
    exampleConsumers: [],
    status: 'proposed',
  },
  {
    id: 'rails-api',
    kind: 'service',
    stacks: ['ruby-rails'],
    release: 'internal',
    summary: 'Rails API service.',
    concerns: [
      'RSpec request specs',
      'RuboCop when configured',
      'database/schema/migration checks',
      'security checks',
      'contract-level integration tests',
      'deployment policy',
    ],
    exampleConsumers: [],
    status: 'proposed',
  },
  {
    id: 'nextjs-workbench',
    kind: 'workbench',
    // A browser workbench is not a Node stack; a Node server beside it is its pack's (ADR-0053).
    stacks: ['nextjs', 'react'],
    release: 'internal',
    summary: 'Next.js/React/Bun workbench.',
    concerns: [
      'Bun scripts preserved as-is',
      'typecheck, lint, build',
      'unit and component tests',
      'browser smoke tests for critical journeys',
      'accessibility checks where relevant',
      'dependency and secret scanning',
    ],
    exampleConsumers: ['local-workbench'],
    status: 'supported',
  },
  {
    id: 'trading-app-node',
    kind: 'trading-bot',
    stacks: ['node-typescript'],
    release: 'internal',
    summary: 'Node-based trading app or bot.',
    concerns: [
      'domain SDK contract tests',
      'market-data fixtures',
      'simulation/paper execution',
      'risk-control tests',
      'secrets isolation',
      'deterministic replay',
    ],
    exampleConsumers: [],
    status: 'proposed',
  },
  {
    id: 'trading-app-ruby',
    kind: 'trading-bot',
    stacks: ['ruby', 'ruby-rails'],
    release: 'internal',
    summary: 'Ruby/Rails trading app or bot.',
    concerns: [
      'RSpec service contracts',
      'job and queue tests',
      'risk-control tests',
      'paper execution tests',
      'gem compatibility',
      'secrets isolation',
    ],
    exampleConsumers: [],
    status: 'proposed',
  },
  {
    id: 'agent-runtime-ts',
    kind: 'agent-runtime',
    stacks: ['node-typescript'],
    release: 'npm',
    summary: 'TypeScript agent runtime or harness.',
    concerns: [
      'runtime compatibility',
      'adapter contracts',
      'policy tests',
      'tool boundary tests',
      'packed consumer examples',
    ],
    exampleConsumers: ['agentic-runtime', 'nexum'],
    status: 'supported',
  },
  {
    id: 'agent-runtime-ruby',
    kind: 'agent-runtime',
    stacks: ['ruby'],
    release: 'rubygems',
    summary: 'Ruby agent runtime.',
    concerns: [
      'Ruby gem checks',
      'Ollama client compatibility',
      'tool/policy boundary tests',
      'executor never calls the LLM directly',
    ],
    exampleConsumers: ['agent-runtime'],
    status: 'supported',
  },
  {
    id: 'monorepo',
    kind: 'monorepo',
    stacks: ['node-typescript', 'ruby'],
    release: 'npm',
    summary: 'Multi-package repository.',
    concerns: [
      'workspace-aware build graph',
      'per-package release selection',
      'dependency boundary checks',
      'package smoke tests',
    ],
    exampleConsumers: ['agentic-sdlc-kit', 'ci-agent'],
    status: 'supported',
  },
  {
    id: 'generic',
    kind: 'generic',
    stacks: [],
    release: 'none',
    summary: 'Any repository not yet recognized: read-only discovery and a minimal, explicitly confirmed profile.',
    concerns: ['read-only inspect', 'explicitly confirmed minimal profile'],
    exampleConsumers: [],
    status: 'supported',
  },
];

export const PROFILES_BY_ID: ReadonlyMap<ProfileId, ProfileDefinition> = new Map(
  PROFILE_CATALOG.map((p) => [p.id, p] as const),
);

export function getProfile(id: ProfileId): ProfileDefinition {
  const def = PROFILES_BY_ID.get(id);
  if (!def) throw new Error(`unknown profile id: ${id}`);
  return def;
}

/**
 * Proposes a profile id for a scan. Proposal is evidence-based and
 * conservative: stacks the scan actually detected drive the choice, and
 * anything ambiguous falls back to `generic`, which requires explicit
 * human confirmation (plan D2/D3). The proposal is never auto-applied.
 */
export function proposeProfileForScan(scan: RepositoryScan): ProfileId {
  const stacks = scan.detectedStacks;
  const has = (s: string): boolean => stacks.includes(s);
  // A React stack is matched by its UI family, the prefix of its stack id.
  const hasReactUi = stacks.some((s) => s.startsWith('react'));
  if (has('ruby-rails')) return 'rails-app';
  if (has('ruby')) return 'ruby-gem';
  if (has('nextjs') || hasReactUi) return 'nextjs-workbench';
  if (has('node-typescript')) return 'node-typescript-sdk';
  return 'generic';
}
