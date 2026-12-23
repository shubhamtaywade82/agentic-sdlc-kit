// packages/cli/src/application/agent/orchestrator/state-store.ts
//
// Durable orchestration state: .ai-kit/state/orchestrations/<featureId>.json in
// the MAIN project root. Writes are atomic (tmp file + rename). A state file that
// does not belong to the requested feature is treated as absent.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { assertSafeIdSegment, kitStateRoot } from '@agentic-sdlc-kit/core';
import type { OrchestrationState } from './types.js';

export function orchestrationPath(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
  return path.join(kitStateRoot(projectRoot), 'state', 'orchestrations', `${featureId}.json`);
}

/**
 * Derive the workflow run id from the feature id: FEATURE-014 -> RUN-014.
 * Fallback for non-uppercase feature ids keeps the Identifier kebab shape.
 */
export function deriveRunId(featureId: string): string {
  const m = /^([A-Z]+)-(\d{3,})$/.exec(featureId);
  if (m) return `RUN-${m[2]}`;
  return `run-${featureId.toLowerCase().replace(/[^a-z0-9-]/g, '-')}`.slice(0, 64);
}

export async function loadOrchestrationState(
  projectRoot: string,
  featureId: string,
): Promise<OrchestrationState | undefined> {
  try {
    const raw = JSON.parse(
      await fs.readFile(orchestrationPath(projectRoot, featureId), 'utf8'),
    ) as OrchestrationState;
    if (raw.featureId !== featureId || typeof raw.workspace !== 'object') return undefined;
    return raw;
  } catch {
    return undefined;
  }
}

export async function saveOrchestrationState(
  projectRoot: string,
  state: OrchestrationState,
): Promise<void> {
  const target = orchestrationPath(projectRoot, state.featureId);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, target);
}
