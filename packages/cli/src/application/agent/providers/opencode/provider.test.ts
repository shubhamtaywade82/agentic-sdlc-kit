import { spawn } from 'node:child_process';
import type * as ChildProcessModule from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentExecutionRequest } from '@agentic-sdlc-kit/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenCodeProvider, buildRunArgv, bypassFlagIn } from './provider.js';

// The spy proves a refused run never reaches spawn(); the real spawn still runs the fake.
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcessModule>();
  return { ...actual, spawn: vi.fn(actual.spawn) };
});

const BYPASS_FLAGS = ['--auto', '--yolo', '--dangerously-skip-permissions'];
const HOSTILE_INSTRUCTIONS = '--yolo "quoted words" $HOME\nsecond line with \'quotes\'';
// Long enough for a loaded machine to start node; a hung run must end as timed_out before
// vitest's own per-test timeout would fire.
const RUN_BUDGET_MS = 4_000;

// Stands in for the OpenCode binary. It refuses any argv but the exact run argv, reads stdin to
// EOF before answering (so an open stdin hangs the run), and echoes what it read as the text.
const FAKE_OPENCODE = `#!/usr/bin/env node
const expected = ['run', '--format', 'json', '--dir', process.env.FAKE_EXPECT_DIR];
const argv = process.argv.slice(2);
if (argv[0] === '--version') {
  process.stdout.write('1.19.6\\n');
} else if (JSON.stringify(argv) !== JSON.stringify(expected)) {
  process.stderr.write('unexpected argv: ' + JSON.stringify(argv));
  process.exit(2);
} else if (process.env.FAKE_MODE === 'idle') {
  setInterval(() => {}, 1000);
} else {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { input += chunk; });
  process.stdin.on('end', () => {
    process.stdout.write(JSON.stringify({ type: 'step_start', sessionID: 'ses_test' }) + '\\n');
    process.stdout.write(JSON.stringify({ type: 'text', part: { type: 'text', text: input } }) + '\\n');
    process.stdout.write(JSON.stringify({ type: 'step_finish', part: { reason: 'stop' } }) + '\\n');
  });
}
`;

let root = '';
let fake = '';

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-opencode-provider-'));
  fake = path.join(root, 'opencode');
  await fs.writeFile(fake, FAKE_OPENCODE);
  await fs.chmod(fake, 0o755);
  vi.mocked(spawn).mockClear();
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

function provider(env: Record<string, string> = {}): OpenCodeProvider {
  return new OpenCodeProvider({
    projectRoot: root,
    cliPath: fake,
    env: { FAKE_EXPECT_DIR: root, ...env },
  });
}

function request(overrides: Partial<AgentExecutionRequest> = {}): AgentExecutionRequest {
  return {
    schemaVersion: 2,
    executionId: 'exec-1',
    workflowRunId: 'run-1',
    taskId: 'task-1',
    providerId: 'opencode',
    taskKind: 'implementation',
    policyHash: 'policy',
    workspace: {
      id: 'ws-1',
      kind: 'directory',
      rootPath: root,
      createdAt: new Date().toISOString(),
    },
    instructions: 'do work',
    context: { relevantFiles: [], constraints: [] },
    permissions: { capabilities: [], writablePaths: [], networkAllowed: false },
    budget: { maxDurationMs: RUN_BUDGET_MS, maxToolCalls: 1 },
    approvalPolicy: { requireApprovalFor: [], allowAutonomousExecution: true },
    ...overrides,
  } as AgentExecutionRequest;
}

describe('OpenCodeProvider', () => {
  it('reports healthy with the version the CLI prints', async () => {
    const health = await provider().healthCheck();
    expect(health).toEqual({ available: true, message: '1.19.6' });
  });

  it('sends the instructions on stdin with a fixed argv and reports completed', async () => {
    const handle = await provider().start(
      request({ instructions: HOSTILE_INSTRUCTIONS }),
      new AbortController().signal,
    );
    const result = await handle.result();
    expect({ status: result.status, summary: result.summary }).toEqual({
      status: 'completed',
      summary: HOSTILE_INSTRUCTIONS,
    });
    expect(result.session?.sessionId).toBe('ses_test');
  });

  it('refuses to start, without spawning, when the approval policy requires approval', async () => {
    const handle = await provider().start(
      request({
        permissions: {
          capabilities: ['repository.write'],
          writablePaths: [],
          networkAllowed: false,
        },
        approvalPolicy: {
          requireApprovalFor: ['repository.write'],
          allowAutonomousExecution: false,
        },
      }),
      new AbortController().signal,
    );
    const result = await handle.result();
    expect(result.status).toBe('needs_approval');
    expect(result.errors[0]?.code).toBe('APPROVAL_REQUIRED');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('reports cancelled with CANCELLED, without spawning, when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const handle = await provider().start(request(), controller.signal);
    const result = await handle.result();
    expect(result.status).toBe('cancelled');
    expect(result.errors[0]?.code).toBe('CANCELLED');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('reports timed_out with PROVIDER_TIMEOUT when the budget ends an idle run', async () => {
    const handle = await provider({ FAKE_MODE: 'idle' }).start(
      request({ budget: { maxDurationMs: 300, maxToolCalls: 1 } }),
      new AbortController().signal,
    );
    const result = await handle.result();
    expect(result.status).toBe('timed_out');
    expect(result.errors[0]?.code).toBe('PROVIDER_TIMEOUT');
  });

  it.each(BYPASS_FLAGS.flatMap((flag) => [flag, `${flag}=true`]))(
    'refuses to start, without spawning, when argv would carry %s',
    async (flag) => {
      // A flag-shaped workspace path stands in for an argv that carries a bypass flag: the
      // builder never emits one, so this is the only way to reach the guard through start().
      const handle = await provider().start(
        request({ workspace: { ...request().workspace, rootPath: flag } }),
        new AbortController().signal,
      );
      const result = await handle.result();
      expect(result.status).toBe('failed');
      expect(result.summary).toContain(flag);
      expect(result.errors[0]?.code).toBe('REQUEST_INVALID');
      expect(spawn).not.toHaveBeenCalled();
    },
  );

  it('refuses resume with SESSION_EXPIRED, without spawning', async () => {
    const result = await (await provider().resume('exec-1', 'token')).result();
    expect(result.status).toBe('failed');
    expect(result.errors[0]?.code).toBe('SESSION_EXPIRED');
    expect(spawn).not.toHaveBeenCalled();
  });
});

describe('buildRunArgv and bypassFlagIn', () => {
  it('builds a fixed run argv that names the workspace and carries no prompt', () => {
    expect(buildRunArgv(request())).toEqual(['run', '--format', 'json', '--dir', root]);
  });

  it.each(BYPASS_FLAGS)('flags %s with or without a value', (flag) => {
    expect(bypassFlagIn(['run', flag])).toBe(flag);
    expect(bypassFlagIn(['run', `${flag}=true`])).toBe(`${flag}=true`);
  });

  it('finds no bypass flag in the argv the provider builds', () => {
    expect(bypassFlagIn(buildRunArgv(request()))).toBeUndefined();
  });
});
