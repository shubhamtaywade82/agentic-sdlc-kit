// packages/cli/src/application/work/route-request.ts
//
// The one place a request is routed for the CLI (`kit work route`) and the
// agent tool (`kit_work_route`), so a person and a host get the same answer.
// Read-only: the Kit config, the profile and the ecosystem snapshot read files and PATH,
// routeWork reads git, Kit state and pack manifests. Nothing is written and no
// process is started beyond git.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseProfileFromYaml,
  readGlobalConfig,
  routeWork,
  type WorkRequestInput,
} from '@agentic-sdlc-kit/core';
import {
  WorkRouteSchema,
  resolveStrictness,
  type IgnoredStrictnessRequest,
  type KitError,
  type MemoryPort,
  type ProjectProfile,
  type StrictnessMode,
  type WorkContext,
  type WorkRoute,
} from '@agentic-sdlc-kit/contracts';
import { ecosystemSnapshot } from '../ecosystem/snapshot.js';

/**
 * The strictness the project asks for in `.ai-kit/project.yml` (ADR-0052). No
 * profile, or a profile without the key, asks for nothing. A profile that does
 * not validate throws: the route must not report a posture nobody declared.
 */
export async function projectStrictness(
  projectRoot: string,
): Promise<ProjectProfile['strictness']> {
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

/** One limitation line for each strictness request the route did not honour. */
function ignoredNote(item: IgnoredStrictnessRequest, mode: StrictnessMode): string {
  const where = item.source === 'repo' ? '.ai-kit/project.yml' : `the ${item.source} setting`;
  return item.why === 'cannot_loosen'
    ? `${where} asks for strictness ${item.requested}; ignored: a repository or task can only tighten the trusted Kit setting (${mode})`
    : `${where} names an unknown strictness ${item.requested}; ignored (${mode})`;
}

/**
 * Q2 / UEO-G1: trusted Kit config (the user's global config.yml, outside the
 * repository) sets the strictness, the project profile may only tighten it,
 * and with neither it is enforced. A Kit config that cannot be read or does
 * not validate throws (readGlobalConfig): the route is refused, never reported
 * at a looser strictness than the user chose.
 */
export async function routeRequest(
  request: WorkRequestInput,
  projectRoot: string,
): Promise<WorkRoute> {
  const home = os.homedir();
  const kit = readGlobalConfig(process.env, home).strictness;
  const resolved = resolveStrictness({ kit, repo: await projectStrictness(projectRoot) });
  const ecosystem = await ecosystemSnapshot(projectRoot).catch(() => undefined);
  const route = await routeWork(request, {
    projectRoot,
    home,
    env: process.env,
    ecosystem,
    strictness: resolved.mode,
  });
  if (resolved.ignored.length === 0) return route;
  const notes = resolved.ignored.map((item) => ignoredNote(item, resolved.mode));
  return WorkRouteSchema.parse({ ...route, limitations: [...route.limitations, ...notes] });
}

export async function routeAndBuildContext(
  request: WorkRequestInput,
  projectRoot: string,
  memoryPort: MemoryPort | null = null,
): Promise<{ route: WorkRoute; context: WorkContext }> {
  const route = await routeRequest(request, projectRoot);
  const { buildContextFromRoute } = await import('./context-discovery.js');
  const context = await buildContextFromRoute(route, projectRoot, memoryPort);
  return { route, context };
}
