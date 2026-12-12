// packages/core/src/discovery/discovery-engine.ts
//
// SPEC §7.2 — read-only investigation that never loads the whole
// repository. The engine composes two injected halves: the repository
// scanner (bounded metadata: git state, detected stacks) and the
// intelligence port (impact facts, discovery-grade provenance). The
// engine stamps the request's task id, activates the profile (the
// scanner's stacks become the report's stack when the port is
// stack-agnostic), validates the merged report, and enforces a hard
// relevant-path budget so discovery cannot become a repo dump.

import {
  Errors,
  TaskImpactReportSchema,
  type RepositoryIntelligencePort,
  type Result,
  type TaskImpactReport,
} from '@agentic-sdlc-kit/contracts';
import { FileSystemRepositoryScanner, type RepositoryScanner } from './repository-scanner.js';

/** More relevant paths than this is a scoping failure, not a discovery. */
export const DISCOVERY_PATH_BUDGET = 50;

export interface DiscoveryInput {
  readonly projectRoot: string;
  readonly taskId: string;
  readonly relevantPaths?: readonly string[];
  readonly intel: RepositoryIntelligencePort;
  readonly scanner?: RepositoryScanner;
}

/**
 * SPEC §7.2: compose the scanner's bounded facts with the port's impact
 * into one schema-valid report. The engine reads no target file
 * contents itself — impact comes from the port, profile from the
 * scanner, and anything that does not validate fails closed.
 */
export async function runDiscovery(input: DiscoveryInput): Promise<Result<TaskImpactReport>> {
  const paths = input.relevantPaths ?? [];
  if (paths.length > DISCOVERY_PATH_BUDGET) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Discovery received ${paths.length} relevant paths (budget ` +
          `${DISCOVERY_PATH_BUDGET}) — scope the task instead of loading the ` +
          `whole repository (SPEC §7.2)`,
      ),
    };
  }

  const scanner = input.scanner ?? new FileSystemRepositoryScanner();
  const scan = await scanner.scan(input.projectRoot);
  if (!scan.ok) return scan;

  const impact = await input.intel.impact({
    taskId: input.taskId,
    relevantPaths: [...paths],
  });

  // The request's task id is authoritative; the port never speaks for
  // another task, and a stack-agnostic port inherits the profile.
  const merged = {
    ...impact,
    schemaVersion: 1,
    taskId: input.taskId,
    ...(impact.stack === undefined || impact.stack === '' ? { stack: scan.value.detectedStacks[0] ?? '' } : {}),
  };

  const parsed = TaskImpactReportSchema.safeParse(merged);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.join('.');
    return {
      ok: false,
      error: Errors.contractInvalid(
        `The intelligence port produced an invalid impact report: ` +
          `${field || 'unknown field'} ${first?.message ?? ''}`.trim(),
      ),
    };
  }
  return { ok: true, value: parsed.data };
}
