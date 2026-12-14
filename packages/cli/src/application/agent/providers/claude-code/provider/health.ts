// packages/cli/src/application/agent/providers/claude-code/provider/health.ts
//
// `claude --version` probe behind healthCheck(). Every outcome is an
// AgentHealth value: a missing binary, a hang past the timeout, or a non-zero
// exit are reported as unavailable, never thrown.

import { spawn } from 'node:child_process';
import type { AgentHealth } from '@agentic-sdlc-kit/contracts';
import { CLAUDE_VERSION_ARGS } from '../claude-argv.js';
import { childEnv } from './types.js';

export interface HealthConfig {
  readonly cliPath: string;
  readonly cliArgvPrefix: readonly string[];
  readonly healthTimeoutMs: number;
  readonly env: Readonly<Record<string, string>>;
}

function timeoutHealth(cfg: HealthConfig): AgentHealth {
  return {
    available: false,
    message: `claude CLI at '${cfg.cliPath}' did not answer --version within ${cfg.healthTimeoutMs}ms`,
  };
}

function notFoundHealth(cfg: HealthConfig, err: Error): AgentHealth {
  return {
    available: false,
    message:
      `claude CLI not found at '${cfg.cliPath}' ` +
      `(${(err as NodeJS.ErrnoException).code ?? 'error'}) — install Claude Code, or inject a ` +
      `provider via createFeatureCommand({ agentProviders })`,
  };
}

function exitHealth(cfg: HealthConfig, code: number | null, sig: NodeJS.Signals | null): AgentHealth {
  if (code === 0) return { available: true, message: `claude CLI available at '${cfg.cliPath}'` };
  return {
    available: false,
    message: `claude CLI at '${cfg.cliPath}' exited ${code ?? `signal ${sig}`} on --version`,
  };
}

export function probeVersion(cfg: HealthConfig): Promise<AgentHealth> {
  return new Promise<AgentHealth>((resolve) => {
    let done = false;
    const child = spawn(cfg.cliPath, [...cfg.cliArgvPrefix, ...CLAUDE_VERSION_ARGS], {
      stdio: ['ignore', 'ignore', 'ignore'],
      shell: false,
      env: childEnv(cfg.env),
    });
    const finish = (health: AgentHealth): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        child.removeAllListeners();
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
      resolve(health);
    };
    const timer = setTimeout(() => finish(timeoutHealth(cfg)), cfg.healthTimeoutMs);
    child.on('error', (err) => finish(notFoundHealth(cfg, err)));
    child.on('exit', (code, sig) => finish(exitHealth(cfg, code, sig)));
  });
}
