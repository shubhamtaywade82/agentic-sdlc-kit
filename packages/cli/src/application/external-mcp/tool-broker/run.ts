import { performance } from 'node:perf_hooks';
import type { ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { invoke } from './invoke.js';
import { record } from './record.js';
import type { Attempt, ExternalCallRequest, ExternalCallResult } from './types.js';

export async function run(
  projectRoot: string,
  server: ExternalMcpServer,
  request: ExternalCallRequest,
  attempt: Attempt,
): Promise<ExternalCallResult> {
  const args = request.args as Record<string, unknown>;
  const t0 = performance.now();
  const outcome = await invoke(projectRoot, server, request.tool, args);
  const durationMs = Math.round(performance.now() - t0);
  const recorded = await record(projectRoot, attempt, {
    status: outcome.status,
    reason: outcome.reason,
    outputHash: outcome.outputHash,
    durationMs,
  });
  return {
    executionId: attempt.executionId,
    status: outcome.status,
    reason: outcome.reason,
    value: outcome.value,
    recorded,
  };
}
