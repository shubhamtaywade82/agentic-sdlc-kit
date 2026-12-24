// packages/cli/src/application/work/context-discovery.ts
//
// Builds a WorkContext from a WorkRoute and project root. Read-only:
// reads git state, stack detection, tree digest, artifact discovery,
// capability discovery, and memory discovery (graceful degradation).

import os from 'node:os';
import path from 'node:path';
import {
  detectGitState,
  detectStacks,
  recordTreeDigest,
  discoverArtifacts,
  discoverCapabilities,
  allKnownCapabilities,
  inferWorkIntent,
  loadCapabilities,
  discoverMemory,
  adoptExistingWork,
} from '@agentic-sdlc-kit/core';
import type { MemoryPort, WorkContext, WorkRoute } from '@agentic-sdlc-kit/contracts';
import { createMemoryPort } from './memory-port.js';
import { buildWorkContext } from '@agentic-sdlc-kit/core';

function buildLimitations(route: WorkRoute): { id: string; type: 'incomplete-context'; description: string; impact: 'minor'; degradable: true }[] {
  return route.limitations.map((l, i) => ({
    id: `lim-${i}`,
    type: 'incomplete-context' as const,
    description: l,
    impact: 'minor' as const,
    degradable: true,
  }));
}

export async function buildContextFromRoute(
  route: WorkRoute,
  projectRoot: string,
  memoryPort: MemoryPort | null = null,
): Promise<WorkContext> {
  const git = await detectGitState(projectRoot);
  const stacks = await detectStacks(projectRoot).catch(() => ({
    detectedStacks: [] as string[],
    packageManagers: [] as string[],
    testFrameworks: [] as string[],
  }));

  let treeFingerprint = 'unknown';
  try {
    const result = await recordTreeDigest(path.resolve(projectRoot));
    if (result.ok) {
      treeFingerprint = result.value.head;
    }
  } catch {
    // Tree digest unavailable — record as unknown
  }

  // Discover existing artifacts (specs, plans, ADRs, tests, feature runs)
  const existingArtifacts = await discoverArtifacts(projectRoot).catch(() => []);

  // Adopt existing work (specs, plans, ADRs, feature runs)
  const adopted = await adoptExistingWork(projectRoot).catch(() => null);

  // Discover capabilities from the registry + project-local capability files
  const intent = inferWorkIntent(
    { schemaVersion: 1, id: `work-${Date.now()}`, text: '', attachments: [], scope: { repositories: [], paths: [], workItemIds: [] }, constraints: { requiredStandards: [] }, recordedAt: new Date().toISOString() },
    route,
  );

  const loaded = await loadCapabilities(projectRoot, os.homedir()).catch(() => ({ descriptors: [], errors: [], source: 'none' }));

  // Merge static registry with loaded capabilities (project-local takes precedence)
  const allCaps = [...loaded.descriptors];
  for (const cap of allKnownCapabilities()) {
    if (!allCaps.some((c) => c.id === cap.id)) {
      allCaps.push(cap);
    }
  }

  const capDiscovery = discoverCapabilities({
    availableCapabilities: allCaps,
    stacks: route.stacks,
    intent,
  });

  // Merge route capabilities with discovered capabilities
  const routeCaps = route.capabilities.map((c) => ({
    id: c.id,
    source: c.source as 'skill-pack' | 'kit' | 'ecosystem' | 'mod',
    kind: c.kind as 'skill' | 'command' | 'tool' | 'workflow' | 'agent',
    reason: c.reason,
    available: c.available,
  }));

  const selectedCapabilities = [...routeCaps, ...capDiscovery.selected]
    .filter((c, i, arr) => arr.findIndex((x) => x.id === c.id) === i); // dedup

  // Use a host-supplied port when present, otherwise create one from the project marker.
  const resolvedMemoryPort = memoryPort ?? await createMemoryPort(projectRoot);
  const memDiscovery = await discoverMemory(resolvedMemoryPort, route.kinds.map((k) => k.kind).join(' '));

  // Build limitations from route + memory discovery
  const limitations = [...buildLimitations(route), ...memDiscovery.limitations];
  if (adopted && adopted.limitations.length > 0) {
    limitations.push(...adopted.limitations.map((l, i) => ({
      id: `adopt-lim-${i}`,
      type: 'incomplete-context' as const,
      description: l,
      impact: 'minor' as const,
      degradable: true,
    })));
  }

  return buildWorkContext({
    requestId: `work-${Date.now()}`,
    repositoryName: path.basename(projectRoot),
    repositoryPath: projectRoot,
    branch: git.branch || route.startingPoint.branch,
    headSha: git.headSha,
    dirty: git.dirty,
    activeRuns: route.startingPoint.activeRuns,
    treeFingerprint,
    stacks: route.stacks,
    conventions: [...(stacks.packageManagers ?? []), ...(stacks.testFrameworks ?? [])],
    existingArtifacts,
    selectedCapabilities,
    relevantMemory: memDiscovery.references,
    limitations,
  });
}
