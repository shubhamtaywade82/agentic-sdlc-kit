import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { VerificationReport } from '@agentic-sdlc-kit/contracts';
import { checkKey, compareVerificationToBaseline, runBaselineChecks } from './baseline-checks.js';

function report(checks: VerificationReport['checks']): VerificationReport {
  return { schemaVersion: 1, runId: 'run-test', status: 'failed', checks };
}

const failing = (id: string, command: string[]) => ({
  id,
  status: 'failed' as const,
  command,
});

const passing = (id: string, command: string[]) => ({
  id,
  status: 'passed' as const,
  command,
});

describe('baseline checks', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-baseline-checks-'));
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('records a failing configured check on the starting tree', async () => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(root, '.ai-kit', 'project.yml'),
      'schemaVersion: 1\nname: fixture\nstack: [node-javascript]\ncommands:\n  test:\n    - [node, -e, "process.exit(1)"]\n',
    );
    const checks = await runBaselineChecks(root);
    expect(checks.failed).toEqual(['test|node -e process.exit(1)']);
  });

  it('records a limitation instead of a pass when the profile is missing', async () => {
    const checks = await runBaselineChecks(root);
    expect(checks.failed).toBeNull();
    expect(checks.limitation).toContain('no .ai-kit/project.yml');
  });

  it('distinguishes a pre-existing failure from one introduced by the change', () => {
    const before = {
      failed: [checkKey({ id: 'test', command: ['node', '--test'] })],
    };
    const after = report([
      failing('test', ['node', '--test']),
      failing('lint', ['npm', 'run', 'lint']),
      passing('typecheck', ['tsc', '--noEmit']),
    ]);
    const comparison = compareVerificationToBaseline(after, before);
    expect(comparison).toEqual({
      baseline: 'recorded',
      failures: [
        { id: 'test', command: ['node', '--test'], origin: 'preexisting' },
        { id: 'lint', command: ['npm', 'run', 'lint'], origin: 'introduced' },
      ],
    });
  });

  it('leaves failures unknown when no baseline check record exists', () => {
    const after = report([failing('test', ['node', '--test'])]);
    expect(compareVerificationToBaseline(after, null)).toEqual({
      baseline: 'missing',
      failures: [{ id: 'test', command: ['node', '--test'], origin: 'unknown' }],
    });
    expect(
      compareVerificationToBaseline(after, { failed: null, limitation: 'no profile' }),
    ).toEqual({
      baseline: 'unavailable',
      limitation: 'no profile',
      failures: [{ id: 'test', command: ['node', '--test'], origin: 'unknown' }],
    });
  });
});
