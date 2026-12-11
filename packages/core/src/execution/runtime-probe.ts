// packages/core/src/execution/runtime-probe.ts
//
// Probes the container runtime daemon (roadmap Phase 8). Asks the daemon, not
// just the binary: a client without a reachable daemon is unavailable. The
// probe result feeds decideExecution; verify --isolated and kit doctor share
// this one implementation so they cannot drift.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ExecutionProfile } from '@agentic-sdlc-kit/contracts';
import { runtimeProbeArgv } from './container-argv.js';
import type { RuntimeProbe } from './isolation-check.js';

const execFileP = promisify(execFile);

const PROBE_TIMEOUT_MS = 15_000;

/** Null for a host profile (nothing to probe); otherwise the daemon probe. */
export async function probeContainerRuntime(profile: ExecutionProfile): Promise<RuntimeProbe | null> {
  if (profile.kind !== 'container') return null;
  const argv = runtimeProbeArgv(profile.container.runtime);
  try {
    const { stdout } = await execFileP(argv[0] as string, argv.slice(1), {
      timeout: PROBE_TIMEOUT_MS,
    });
    return {
      reachable: stdout.trim().length > 0,
      detail: `daemon ${stdout.trim() || 'returned no version'}`,
    };
  } catch (cause) {
    return {
      reachable: false,
      detail:
        cause instanceof Error ? (cause.message.split('\n')[0] ?? 'probe failed') : 'probe failed',
    };
  }
}
