// packages/core/src/tdd/strength/executor.ts
// Default mutation-tool executor: shell:false, one process, a hard timeout, bounded output.
// Mirrors the verification runner's guarantees for the mutation subprocess.

import type { ChildProcess } from 'node:child_process';
import type { StrengthExecutor, StrengthOutcome } from './types.js';

/** 2 MB of output: mutation reports are large but bounded. */
const MAX_OUTPUT = 2 * 1024 * 1024;

export const defaultStrengthExecutor: StrengthExecutor = async (command, opts) => {
  const { spawn } = await import('node:child_process');
  const [file, ...args] = [...command];
  if (!file) {
    return {
      exitCode: 1,
      output: 'empty command array',
      timedOut: false,
      durationMs: 0,
      spawnError: 'empty command array',
    };
  }
  return runBoundedProcess(() => spawn(file, args, { cwd: opts.cwd, shell: false }), opts.timeoutMs);
};

function runBoundedProcess(start: () => ChildProcess, timeoutMs: number): Promise<StrengthOutcome> {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = start();
    let output = '';
    const append = (chunk: Buffer | string): void => {
      if (output.length < MAX_OUTPUT) output += chunk.toString();
    };
    child.stdout?.on('data', append);
    child.stderr?.on('data', append);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        exitCode: null,
        output,
        timedOut: false,
        durationMs: Date.now() - started,
        spawnError: err.message,
      });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ exitCode: code, output, timedOut, durationMs: Date.now() - started });
    });
  });
}
