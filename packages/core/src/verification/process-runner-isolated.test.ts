// packages/core/src/verification/process-runner-isolated.test.ts
//
// Roadmap Phase 8 (issue #49): ProcessVerificationRunner routes commands
// through the container driver when an execution profile demands it, and fails
// closed when isolation is required but unavailable. The executor is injected,
// so no container runtime is needed to prove the routing.
import { describe, expect, it, vi } from 'vitest';
import type { ExecutionProfile } from '@agentic-sdlc-kit/contracts';
import { decideExecution } from '../execution/isolation-check.js';
import { type IsolationRequest } from './isolated-execution.js';
import {
  ProcessVerificationRunner,
  type CommandOutcome,
} from './process-runner.js';

const DIGEST = 'b'.repeat(64);

function containerProfile(): ExecutionProfile {
  return {
    schemaVersion: 1,
    kind: 'container',
    requireIsolation: true,
    container: {
      runtime: 'docker',
      image: `registry.example/tools/node@sha256:${DIGEST}`,
      network: 'none',
      allowedHosts: [],
      cpus: 2,
      memoryMb: 2048,
      timeoutSeconds: 600,
    },
  };
}

/** Records every invocation; resolves each with a canned passing outcome. */
function fakeExecutor(outcome?: Partial<CommandOutcome>) {
  const calls: Array<{ cmd: string[]; timeoutMs: number }> = [];
  const exec = (cmd: readonly string[], _cwd: string, timeoutMs: number): Promise<CommandOutcome> => {
    calls.push({ cmd: [...cmd], timeoutMs });
    return Promise.resolve({
      status: 'passed',
      exitCode: 0,
      durationMs: 5,
      output: 'fake-out',
      truncated: false,
      timedOut: false,
      ...outcome,
    });
  };
  return { calls, exec };
}

const baseProfile = {
  schemaVersion: 1,
  name: 'test-app',
  stack: ['node-typescript'],
  commands: { test: [['node', '--test']] },
} as const;

function request(profile: ExecutionProfile, decision: ReturnType<typeof decideExecution>): IsolationRequest {
  return { profile, workspace: '/abs/workspace', decision };
}

describe('ProcessVerificationRunner with isolation', () => {
  it('container mode: each command runs as the container argv, timeout capped by the profile', async () => {
    const profile = containerProfile();
    const decision = decideExecution(profile, { reachable: true, detail: 'daemon' });
    const { calls, exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    const res = await runner.run(baseProfile, {
      cwd: '/abs/workspace',
      isolation: request(profile, decision),
      timeoutMs: 10_000, // 10 s command bound vs 600 s profile cap → 10 s
    });
    expect(res.ok).toBe(true);
    const call = calls[0];
    if (!call) throw new Error('executor was never invoked');
    expect(call.cmd[0]).toBe('docker');
    expect(call.cmd).toContain('run');
    expect(call.cmd).toContain(`registry.example/tools/node@sha256:${DIGEST}`);
    // The original command is the container payload, after the image.
    const imageAt = call.cmd.indexOf(`registry.example/tools/node@sha256:${DIGEST}`);
    expect(call.cmd.slice(imageAt + 1)).toEqual(['node', '--test']);
    // The profile's own timeout is not the binding bound here.
    expect(call.timeoutMs).toBe(10_000);
    // The report records the CONFIGURED command, and the evidence says it ran isolated.
    if (!res.ok) throw new Error('unreachable');
    expect(res.value.checks[0]?.command).toEqual(['node', '--test']);
    expect(res.value.checks[0]?.evidence?.join('\n')).toContain('isolation: container');
  });

  it('container mode: the profile timeoutSeconds caps a longer command timeout', async () => {
    const profile = containerProfile();
    const short: ExecutionProfile = {
      ...profile,
      container: { ...profile.container, timeoutSeconds: 1 },
    };
    const decision = decideExecution(short, { reachable: true, detail: 'daemon' });
    const { calls, exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    await runner.run(baseProfile, {
      cwd: '/abs/workspace',
      isolation: request(short, decision),
      timeoutMs: 60_000,
    });
    expect(calls[0]?.timeoutMs).toBe(1_000);
  });

  it('runCommand in container mode routes through the driver too', async () => {
    const profile = containerProfile();
    const decision = decideExecution(profile, { reachable: true, detail: 'daemon' });
    const { calls, exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    const res = await runner.runCommand(['node', '--test'], {
      cwd: '/abs/workspace',
      isolation: request(profile, decision),
    });
    expect(res.ok).toBe(true);
    expect(calls[0]?.cmd[0]).toBe('docker');
  });

  it('runCommand records WHERE it ran: the result carries the isolation evidence line', async () => {
    const profile = containerProfile();
    const decision = decideExecution(profile, { reachable: true, detail: 'daemon' });
    const { exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    const res = await runner.runCommand(['node', '--test'], {
      cwd: '/abs/workspace',
      isolation: request(profile, decision),
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.isolation).toContain('isolation: container');
      expect(res.value.isolation).toContain(DIGEST);
    }
  });

  it('runCommand advisory fallback carries the fallback note as its isolation evidence', async () => {
    const profile: ExecutionProfile = { ...containerProfile(), requireIsolation: false };
    const decision = decideExecution(profile, { reachable: false, detail: 'daemon down' });
    const { calls, exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    const res = await runner.runCommand(['node', '--test'], {
      cwd: '/abs/workspace',
      isolation: request(profile, decision),
    });
    expect(res.ok).toBe(true);
    // Host execution: the argv IS the configured command.
    expect(calls[0]?.cmd).toEqual(['node', '--test']);
    if (res.ok) {
      expect(res.value.isolation).toContain('isolation: advisory fallback to host');
    }
  });

  it('a plain host runCommand carries no isolation evidence', async () => {
    const { exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    const res = await runner.runCommand(['node', '--test'], { cwd: '/abs/workspace' });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.isolation).toBeUndefined();
  });

  it('runCommand container names stay unique even within the same millisecond', async () => {
    const profile = containerProfile();
    const decision = decideExecution(profile, { reachable: true, detail: 'daemon' });
    const { calls, exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    const frozenNow = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      await runner.runCommand(['node', 'a'], { cwd: '/w', isolation: request(profile, decision) });
      await runner.runCommand(['node', 'b'], { cwd: '/w', isolation: request(profile, decision) });
    } finally {
      frozenNow.mockRestore();
    }
    const names = calls.map((c) => c.cmd[c.cmd.indexOf('--name') + 1]);
    expect(new Set(names).size).toBe(2);
    for (const n of names) expect(n).toMatch(/^kit-[a-z0-9][a-z0-9_.-]{0,62}$/);
  });

  it('required isolation with an unreachable runtime fails closed: no command executes', async () => {
    const profile = containerProfile();
    const decision = decideExecution(profile, { reachable: false, detail: 'daemon down' });
    const { calls, exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    const res = await runner.run(baseProfile, {
      cwd: '/abs/workspace',
      isolation: request(profile, decision),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('Refusing to run on the host');
    expect(calls).toHaveLength(0);
    const cmdRes = await runner.runCommand(['node', '--test'], {
      cwd: '/abs/workspace',
      isolation: request(profile, decision),
    });
    expect(cmdRes.ok).toBe(false);
  });

  it('advisory fallback runs the command on the host and notes the fallback', async () => {
    const profile: ExecutionProfile = { ...containerProfile(), requireIsolation: false };
    const decision = decideExecution(profile, { reachable: false, detail: 'daemon down' });
    const { calls, exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    const res = await runner.run(baseProfile, {
      cwd: '/abs/workspace',
      isolation: request(profile, decision),
    });
    expect(res.ok).toBe(true);
    // Host execution: the argv IS the configured command, no docker wrapper.
    expect(calls[0]?.cmd).toEqual(['node', '--test']);
    if (res.ok) {
      expect(res.value.checks[0]?.evidence?.join('\n')).toContain('isolation: advisory fallback to host');
    }
  });

  it('network allowlist is refused before anything executes', async () => {
    const profile = containerProfile();
    const allow: ExecutionProfile = {
      ...profile,
      container: { ...profile.container, network: 'allowlist', allowedHosts: ['registry.npmjs.org'] },
    };
    const decision = decideExecution(allow, { reachable: true, detail: 'daemon' });
    const { calls, exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    const res = await runner.run(baseProfile, {
      cwd: '/abs/workspace',
      isolation: request(allow, decision),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('allowlist');
    expect(calls).toHaveLength(0);
  });

  it('container names are unique per command and match the safe identifier rule', async () => {
    const many = {
      ...baseProfile,
      commands: { test: [['node', 'a'], ['node', 'b'], ['node', 'c']] },
    };
    const profile = containerProfile();
    const decision = decideExecution(profile, { reachable: true, detail: 'daemon' });
    const { calls, exec } = fakeExecutor();
    const runner = new ProcessVerificationRunner(exec);
    await runner.run(many, {
      cwd: '/abs/workspace',
      isolation: request(profile, decision),
    });
    const names = calls.map((c) => c.cmd[c.cmd.indexOf('--name') + 1]);
    expect(new Set(names).size).toBe(3);
    for (const n of names) expect(n).toMatch(/^kit-[a-z0-9][a-z0-9_.-]{0,62}$/);
  });
});
