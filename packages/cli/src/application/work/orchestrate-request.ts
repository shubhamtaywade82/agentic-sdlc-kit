// packages/cli/src/application/work/orchestrate-request.ts
//
// The one place a request is orchestrated for the CLI (`kit work orchestrate`)
// and the agent tool, so a person and a host get the same answer.
//
// Read-only: routes (through routeRequest), builds context, plan, and evidence.
// Nothing is written.

import path from 'node:path';
import { orchestrateWork, type WorkRequestInput } from '@agentic-sdlc-kit/core';
import type { MemoryPort, WorkRequest, WorkRoute } from '@agentic-sdlc-kit/contracts';
import type { OrchestrationResult } from '@agentic-sdlc-kit/core';
import { routeRequest } from './route-request.js';

export async function orchestrateRequest(
  text: string,
  projectRoot: string,
  attachments: string[] = [],
  memoryPort: MemoryPort | null = null,
): Promise<OrchestrationResult> {
  // The one route path (UEO-G1): strictness from trusted Kit config, the
  // profile tightens only, and an unreadable Kit config or profile refuses.
  const request: WorkRequestInput = { text, attachments };
  const route: WorkRoute = await routeRequest(request, projectRoot);

  // Build a WorkRequest from the input
  const workRequest: WorkRequest = {
    schemaVersion: 1,
    id: `work-${Date.now()}`,
    text,
    attachments,
    scope: { repositories: [], paths: [], workItemIds: [] },
    constraints: { requiredStandards: [] },
    recordedAt: new Date().toISOString(),
  };

  // Build context from route (includes artifact discovery, capability discovery, memory)
  const { buildContextFromRoute } = await import('./context-discovery.js');
  const context = await buildContextFromRoute(route, projectRoot, memoryPort);

  // Adopt existing work (specs, plans, ADRs, feature runs)
  const { adoptExistingWork } = await import('@agentic-sdlc-kit/core');
  const adopted = await adoptExistingWork(projectRoot);

  // Build plan tasks from route recipe, but incorporate adopted tasks
  const tasks = adopted.adoptedTasks.length > 0
    ? adopted.adoptedTasks
    : route.recipe.map((step, i) => ({
        id: `task-${i + 1}`,
        description: step,
        kind: route.kinds[0]?.kind ?? 'explore',
        acceptanceCriteria: [],
        dependencies: i > 0 ? [`task-${i}`] : [],
        likelyFiles: [],
        estimatedScope: 'm' as const,
        risk: 'low' as const,
        verification: { command: [], expectedStatus: 'passed' as const },
        requiresApproval: false,
        status: 'pending' as const,
      }));

  const result = orchestrateWork({
    request: workRequest,
    route,
    contextInput: {
      requestId: workRequest.id,
      repositoryName: path.basename(projectRoot),
      repositoryPath: projectRoot,
      branch: route.startingPoint.branch,
      headSha: 'unknown',
      dirty: route.startingPoint.dirty,
      activeRuns: route.startingPoint.activeRuns,
      treeFingerprint: 'unknown',
      stacks: route.stacks,
      conventions: [],
    },
    context,
    planInput: {
      tasks,
      verification: {
        profile: route.verification,
        additionalChecks: [],
        gateMode: 'warn',
        mutationTesting: false,
      },
    },
  });

  return result;
}
