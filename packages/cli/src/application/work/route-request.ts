// packages/cli/src/application/work/route-request.ts
//
// The one place a request is routed for the CLI (`kit work route`) and the
// agent tool (`kit_work_route`), so a person and a host get the same answer.
// Read-only: the ecosystem snapshot reads files and PATH, routeWork reads git,
// Kit state and pack manifests. Nothing is written and no process is started
// beyond git.

import os from 'node:os';
import { routeWork, type WorkRequestInput } from '@agentic-sdlc-kit/core';
import type { WorkRoute } from '@agentic-sdlc-kit/contracts';
import { ecosystemSnapshot } from '../ecosystem/snapshot.js';

export async function routeRequest(
  request: WorkRequestInput,
  projectRoot: string,
): Promise<WorkRoute> {
  const ecosystem = await ecosystemSnapshot(projectRoot).catch(() => undefined);
  return routeWork(request, { projectRoot, home: os.homedir(), env: process.env, ecosystem });
}
