// packages/cli/src/commands/verify-isolated.test.ts
//
// `kit verify --isolated` (issue #49 first increment): the flag requires a
// declared container execution profile, probes the runtime, and fails closed —
// no profile, host profile, invalid profile, unreachable runtime, or an
// unenforceable allowlist each refuse instead of running on the host. A
// reachable runtime routes the verification command through the container
// driver; the fake runtime on PATH stands in for a real daemon.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { verifyCommand } from './verify.js';
import type { CommandContext } from './types.js';

function ctx(cwd: string, argv: string[]): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return {
    argv,
    cwd,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    out,
    err,
  };
}

const DIGEST = 'b'.repeat(64);

const projectYml = `schemaVersion: 1
name: isolated-app
stack: [node-typescript]
commands:
  test:
    - ['node', '-e', 'process.exit(0)']
`;

function containerExecutionYml(overrides: Record<string, unknown> = {}): string {
  const container = {
    runtime: 'docker',
    image: `registry.example/tools/node@sha256:${DIGEST}`,
    network: 'none',
    allowedHosts: [],
    cpus: 2,
    memoryMb: 2048,
    timeoutSeconds: 600,
    ...overrides,
  };
  return ['schemaVersion: 1', 'kind: container', 'requireIsolation: true', `container:`, ...Object.entries(container).map(([k, v]) => `  ${k}: ${JSON.stringify(v)}`)].join('\n') + '\n';
}

let root: string;
let savedPath: string | undefined;

async function fakeRuntime(exitCode: number): Promise<string> {
  const bin = path.join(root, 'bin');
  await fs.mkdir(bin, { recursive: true });
  const docker = path.join(bin, 'docker');
  await fs.writeFile(docker, `#!/bin/sh\necho "fake daemon"\nexit ${exitCode}\n`);
  await fs.chmod(docker, 0o755);
  return bin;
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-verify-iso-'));
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), projectYml);
  savedPath = process.env['PATH'];
});

afterEach(async () => {
  if (savedPath === undefined) delete process.env['PATH'];
  else process.env['PATH'] = savedPath;
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit verify --isolated', () => {
  it('no execution profile declared: refuses with a clear message, exit 1', async () => {
    const c = ctx(root, ['--isolated']);
    const res = await verifyCommand.run(c);
    expect(res.exitCode).toBe(1);
    expect(c.err.join('')).toContain('execution.yml');
    expect(c.err.join('')).toContain('--isolated');
  });

  it('a host profile is refused: --isolated demands a container', async () => {
    await fs.writeFile(path.join(root, '.ai-kit', 'execution.yml'), 'schemaVersion: 1\nkind: host\nrequireIsolation: false\n');
    const c = ctx(root, ['--isolated']);
    const res = await verifyCommand.run(c);
    expect(res.exitCode).toBe(1);
    expect(c.err.join('')).toContain('kind: container');
  });

  it('an invalid profile is refused with the parse error', async () => {
    await fs.writeFile(path.join(root, '.ai-kit', 'execution.yml'), 'kind: container\nnot: valid\n');
    const c = ctx(root, ['--isolated']);
    const res = await verifyCommand.run(c);
    expect(res.exitCode).toBe(1);
    expect(c.err.join('')).toContain('execution profile');
  });

  it('an unreachable runtime fails closed: exit 1, refusal on stderr', async () => {
    process.env['PATH'] = await fakeRuntime(125);
    await fs.writeFile(path.join(root, '.ai-kit', 'execution.yml'), containerExecutionYml());
    const c = ctx(root, ['--isolated']);
    const res = await verifyCommand.run(c);
    expect(res.exitCode).toBe(1);
    expect(c.err.join('')).toContain('Refusing to run on the host');
  });

  it('network allowlist fails closed: enforcement is not implemented yet', async () => {
    process.env['PATH'] = await fakeRuntime(0);
    await fs.writeFile(
      path.join(root, '.ai-kit', 'execution.yml'),
      containerExecutionYml({ network: 'allowlist', allowedHosts: ['registry.npmjs.org'] }),
    );
    const c = ctx(root, ['--isolated']);
    const res = await verifyCommand.run(c);
    expect(res.exitCode).toBe(1);
    expect(c.err.join('')).toContain('allowlist');
  });

  it('a reachable runtime runs the command through the container driver and records the isolation evidence', async () => {
    // The fake docker answers BOTH the daemon probe and the container run.
    process.env['PATH'] = await fakeRuntime(0);
    await fs.writeFile(path.join(root, '.ai-kit', 'execution.yml'), containerExecutionYml());
    const c = ctx(root, ['--isolated', '--json']);
    const res = await verifyCommand.run(c);
    expect(res.exitCode).toBe(0);
    const json = JSON.parse(c.out.join('')) as {
      status: string;
      checks: Array<{ status: string; command: string[]; evidence?: string[] }>;
    };
    expect(json.status).toBe('passed');
    expect(json.checks[0]?.command).toEqual(['node', '-e', 'process.exit(0)']);
    expect(json.checks[0]?.evidence?.join('\n')).toContain('isolation: container');
  });

  it('plain kit verify without the flag is unchanged: host execution, no isolation evidence', async () => {
    await fs.writeFile(path.join(root, '.ai-kit', 'execution.yml'), containerExecutionYml());
    const c = ctx(root, ['--json']);
    const res = await verifyCommand.run(c);
    expect(res.exitCode).toBe(0);
    const json = JSON.parse(c.out.join('')) as {
      checks: Array<{ evidence?: string[] }>;
    };
    expect(json.checks[0]?.evidence?.join('\n')).not.toContain('isolation:');
  });
});
