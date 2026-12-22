// packages/cli/src/application/work/route-request.ts
//
// The one place a request is routed for the CLI (`kit work route`) and the
// agent tool (`kit_work_route`), so a person and a host get the same answer.
// Read-only: the profile and the ecosystem snapshot read files and PATH,
// routeWork reads git, Kit state and pack manifests. Nothing is written and no
// process is started beyond git.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseProfileFromYaml, routeWork, type WorkRequestInput } from '@agentic-sdlc-kit/core';
import type { KitError, ProjectProfile, WorkRoute, WorkContext } from '@agentic-sdlc-kit/contracts';
import { ecosystemSnapshot } from '../ecosystem/snapshot.js';

/**
 * The strictness the project declares in `.ai-kit/project.yml` (ADR-0052). No
 * profile, or a profile without the key, leaves the route at its advisory
 * default. A profile that does not validate throws: the route must not report
 * a posture the project never declared.
 */
async function projectStrictness(projectRoot: string): Promise<ProjectProfile['strictness']> {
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

/** Schema issues as `path: message`, or the error's own message when it carries none. */
function problemOf(error: KitError): string {
  const issues = error.details?.issues;
  if (!Array.isArray(issues) || issues.length === 0) return error.message;
  return issues
    .map((issue: { path: string; message: string }) => `${issue.path}: ${issue.message}`)
    .join('; ');
}

export async function routeRequest(
  request: WorkRequestInput,
  projectRoot: string,
): Promise<WorkRoute> {
  const strictness = await projectStrictness(projectRoot);
  const ecosystem = await ecosystemSnapshot(projectRoot).catch(() => undefined);
  return routeWork(request, {
    projectRoot,
    home: os.homedir(),
    env: process.env,
    ecosystem,
    strictness,
  });
}

export async function routeAndBuildContext(
  request: WorkRequestInput,
  projectRoot: string,
): Promise<{ route: WorkRoute; context: WorkContext }> {
  const route = await routeRequest(request, projectRoot);
  const { buildContextFromRoute } = await import('./context-discovery.js');
  const context = await buildContextFromRoute(route, projectRoot);
  return { route, context };
}
