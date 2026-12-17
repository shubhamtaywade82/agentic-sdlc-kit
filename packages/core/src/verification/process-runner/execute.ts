// packages/core/src/verification/process-runner/execute.ts
// The default executor: argv array, shell: false, one process group per command.

import { runToSettlement } from '../process-run.js';
import { toCommandOutcome } from './outcome.js';
import type { CommandOutcome } from './types.js';

export function executeProcess(
  cmd: readonly string[],
  cwd: string,
  timeoutMs: number,
  maxOutputBytes: number,
): Promise<CommandOutcome> {
  const [file, ...args] = cmd;
  if (!file) {
    return Promise.resolve({
      status: 'failed',
      exitCode: 1,
      durationMs: 0,
      output: 'Empty command array',
      truncated: false,
      timedOut: false,
      spawnError: 'empty command array',
    });
  }
  return runToSettlement(file, args, cwd, timeoutMs, maxOutputBytes).then(toCommandOutcome);
}
