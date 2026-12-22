// packages/core/src/work/work-context.ts
//
// Universal work orchestration — context discovery.
//
// Builds a WorkContext from a repository snapshot and discovered
// artifacts, standards, architecture, memory, and capabilities.

import type {
  WorkContext,
  WorkRepositorySnapshot,
  ArtifactReference,
  StandardReference,
  ArchitectureReference,
  MemoryReference,
  CapabilityReference,
  WorkProgress,
  ContextLimitation,
} from '@agentic-sdlc-kit/contracts';

export interface ContextDiscoveryInput {
  readonly requestId: string;
  readonly repositoryName: string;
  readonly repositoryPath: string;
  readonly branch: string;
  readonly headSha: string;
  readonly dirty: boolean;
  readonly activeRuns: string[];
  readonly treeFingerprint: string;
  readonly stacks: string[];
  readonly conventions: string[];
  readonly existingArtifacts?: ArtifactReference[];
  readonly projectStandards?: StandardReference[];
  readonly architectureContext?: ArchitectureReference[];
  readonly relevantMemory?: MemoryReference[];
  readonly selectedCapabilities?: CapabilityReference[];
  readonly limitations?: ContextLimitation[];
}

/**
 * Build a WorkContext from discovered repository state.
 */
export function buildWorkContext(input: ContextDiscoveryInput): WorkContext {
  const now = new Date().toISOString();

  const repositorySnapshot: WorkRepositorySnapshot = {
    name: input.repositoryName,
    path: input.repositoryPath,
    branch: input.branch,
    headSha: input.headSha,
    dirty: input.dirty,
    activeRuns: input.activeRuns,
    treeFingerprint: input.treeFingerprint,
    stacks: input.stacks,
    conventions: input.conventions,
  };

  const progress: WorkProgress = {
    status: input.activeRuns.length > 0 ? 'active' : 'ready',
    tasksCompleted: 0,
    tasksTotal: 0,
  };

  return {
    schemaVersion: 1,
    requestId: input.requestId,
    repositories: [repositorySnapshot],
    existingArtifacts: input.existingArtifacts ?? [],
    projectStandards: input.projectStandards ?? [],
    architectureContext: input.architectureContext ?? [],
    relevantMemory: input.relevantMemory ?? [],
    selectedCapabilities: input.selectedCapabilities ?? [],
    currentProgress: progress,
    limitations: input.limitations ?? [],
    updatedAt: now,
  };
}
