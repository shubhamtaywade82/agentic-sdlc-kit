// packages/core/src/work/multi-repo.ts
//
// Universal work orchestration — cross-repository execution.
//
// A work request can span multiple repositories. This module aggregates
// context, artifacts, and capabilities from all repositories into a
// single WorkContext and produces a coordinated WorkPlan.

import type {
  WorkContext,
  WorkRepositorySnapshot,
  ArtifactReference,
  CapabilityReference,
  ContextLimitation,
  WorkProgress,
} from '@agentic-sdlc-kit/contracts';

export interface MultiRepoContextInput {
  readonly requestId: string;
  readonly repositories: ReadonlyArray<{
    readonly name: string;
    readonly path: string;
    readonly branch: string;
    readonly headSha: string;
    readonly dirty: boolean;
    readonly activeRuns: string[];
    readonly treeFingerprint: string;
    readonly stacks: string[];
    readonly conventions: string[];
    readonly existingArtifacts?: ArtifactReference[];
    readonly selectedCapabilities?: CapabilityReference[];
    readonly limitations?: ContextLimitation[];
  }>;
}

/**
 * Build a unified WorkContext from multiple repository snapshots.
 *
 * Aggregates artifacts, capabilities, and limitations from all repos.
 * The first repository is the primary; others are secondary.
 */
export function buildMultiRepoContext(input: MultiRepoContextInput): WorkContext {
  const now = new Date().toISOString();

  const repositories: WorkRepositorySnapshot[] = input.repositories.map((r) => ({
    name: r.name,
    path: r.path,
    branch: r.branch,
    headSha: r.headSha,
    dirty: r.dirty,
    activeRuns: r.activeRuns,
    treeFingerprint: r.treeFingerprint,
    stacks: r.stacks,
    conventions: r.conventions,
  }));

  const allArtifacts = input.repositories.flatMap((r) => r.existingArtifacts ?? []);
  const allCapabilities = input.repositories.flatMap((r) => r.selectedCapabilities ?? []);
  const allLimitations = input.repositories.flatMap((r) => r.limitations ?? []);

  // Deduplicate capabilities by id
  const seenCaps = new Set<string>();
  const uniqueCaps: CapabilityReference[] = [];
  for (const cap of allCapabilities) {
    if (!seenCaps.has(cap.id)) {
      seenCaps.add(cap.id);
      uniqueCaps.push(cap);
    }
  }

  // Deduplicate artifacts by path
  const seenArts = new Set<string>();
  const uniqueArts: ArtifactReference[] = [];
  for (const art of allArtifacts) {
    if (!seenArts.has(art.path)) {
      seenArts.add(art.path);
      uniqueArts.push(art);
    }
  }

  const progress: WorkProgress = {
    status: input.repositories.some((r) => r.activeRuns.length > 0) ? 'active' : 'ready',
    tasksCompleted: 0,
    tasksTotal: 0,
  };

  return {
    schemaVersion: 1,
    requestId: input.requestId,
    repositories,
    existingArtifacts: uniqueArts,
    projectStandards: [],
    architectureContext: [],
    relevantMemory: [],
    selectedCapabilities: uniqueCaps,
    currentProgress: progress,
    limitations: allLimitations,
    updatedAt: now,
  };
}

/**
 * Summarize the cross-repo context for reporting.
 */
export function summarizeMultiRepoContext(ctx: WorkContext): string {
  const parts: string[] = [];
  parts.push(`Repositories: ${ctx.repositories.map((r) => r.name).join(', ')}`);
  parts.push(`Stacks: ${ctx.repositories.map((r) => `${r.name}: ${r.stacks.join(', ')}`).join('; ')}`);
  parts.push(`Artifacts: ${ctx.existingArtifacts.length}`);
  parts.push(`Capabilities: ${ctx.selectedCapabilities.length}`);
  parts.push(`Limitations: ${ctx.limitations.length}`);
  return parts.join('\n');
}
