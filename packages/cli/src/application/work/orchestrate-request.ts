// packages/cli/src/application/work/orchestrate-request.ts
//
// The one place a request is orchestrated for the CLI (`kit work orchestrate`)
// and the agent tool, so a person and a host get the same answer.
//
// Read-only: routes, builds context, plan, and evidence. Nothing is written.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseProfileFromYaml, routeWork, orchestrateWork, type WorkRequestInput } from '@agentic-sdlc-kit/core';
import type { WorkRequest, WorkRoute } from '@agentic-sdlc-kit/contracts';
import type { OrchestrationResult } from '@agentic-sdlc-kit/core';
import { ecosystemSnapshot } from '../ecosystem/snapshot.js';

async function projectStrictness(projectRoot: string) {
  const file = path.join(projectRoot, '.ai-kit', 'project.yml');
  let yaml: string;
  try {
    yaml = await fs.readFile(file, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return undefined;
    throw err;
  }
  const parsed = parseProfileFromYaml(yaml);
  if (!parsed.ok) throw new Error(`.ai-kit/project.yml is invalid: ${problemOf(parsed.error)}`);
  return parsed.value.strictness;
}

function problemOf(error: { message: string; details?: { issues?: { path: string; message: string }[] } }): string {
  const issues = error.details?.issues;
  if (!Array.isArray(issues) || issues.length === 0) return error.message;
  return issues.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
}

export async function orchestrateRequest(
  text: string,
  projectRoot: string,
  attachments: string[] = [],
): Promise<OrchestrationResult> {
  const strictness = await projectStrictness(projectRoot);
  const ecosystem = await ecosystemSnapshot(projectRoot).catch(() => undefined);

  const request: WorkRequestInput = { text, attachments };
  const route: WorkRoute = await routeWork(request, {
    projectRoot,
    home: os.homedir(),
    env: process.env,
    ecosystem,
    strictness,
  });

  // Build a WorkRequest from the input
  const workRequest: WorkRequest = {
    schemaVersion: 1,
    id: `work-${Date.now()}`,
    text,
    attachments,
    scope: { repositories: [], paths: [], workItemIds: [] },
    constraints: { autonomyCeiling: 'A2', requiredStandards: [] },
    recordedAt: new Date().toISOString(),
  };

  // Build context from route (includes artifact discovery, capability discovery, memory)
  const { buildContextFromRoute } = await import('./context-discovery.js');
  const context = await buildContextFromRoute(route, projectRoot);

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
