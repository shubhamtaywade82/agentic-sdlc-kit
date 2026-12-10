import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { serializeProfileYaml } from '@agentic-sdlc-kit/core';
import {
  analyzeReview,
  collectReview,
  resolveReview,
  startReview,
  verifyReview,
} from './index.js';

const execFileAsync = promisify(execFile);

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', ['-C', cwd, ...args]);
  return stdout.trim();
}

async function makeGitRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rev-svc-'));
  await git(dir, 'init', '-b', 'main');
  await git(dir, 'config', 'user.email', 'test@example.com');
  await git(dir, 'config', 'user.name', 'Tester');
  await fs.mkdir(path.join(dir, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(dir, '.ai-kit', 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'svc-test',
      stack: ['node-typescript'],
      commands: { test: [['node', '-e', 'process.exit(0)']] },
    }),
  );
  await fs.mkdir(path.join(dir, 'src'), { recursive: true });
  await fs.writeFile(path.join(dir, 'src', 'index.ts'), 'export const a = 1;\n');
  await git(dir, 'add', '.');
  await git(dir, 'commit', '-m', 'init');

  await git(dir, 'checkout', '-b', 'feat/x');
  await fs.writeFile(path.join(dir, 'src', 'index.ts'), 'export const a = 2;\n');
  await git(dir, 'add', 'src/index.ts');
  await git(dir, 'commit', '-m', 'change');
  return dir;
}

describe('review-service', () => {
  it('detects git diff, collects scanners, analyzes, resolves, and verifies against HEAD', async () => {
    const dir = await makeGitRepo();
    const head = await git(dir, 'rev-parse', 'HEAD');

    const started = await startReview({ projectRoot: dir, runId: 'REV-301', baseRef: 'main' });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.value.revision).toBe(head);
    expect(started.value.files).toEqual(['src/index.ts']);

    const collected = await collectReview(dir, 'REV-301');
    expect(collected.ok).toBe(true);
    if (!collected.ok) return;
    expect(collected.value.state.stage).toBe('analyze');

    const analyzed = await analyzeReview({
      projectRoot: dir,
      runId: 'REV-301',
      standardsAssessment: '1 P1 finding.',
      specificationAssessment: 'No spec.',
      findings: [
        {
          id: 'F-001',
          severity: 'P1',
          axis: 'standards',
          classification: 'correctness',
          adjudication: 'confirmed',
          disposition: 'open',
          tool: 'agent',
          location: { path: 'src/index.ts', line: 1 },
          title: 'Missing guard',
          scenario: 'Null input throws.',
          impact: 'Crash.',
          evidence: 'Line 1.',
          evidenceRefs: ['src/index.ts:1'],
          action: 'Add check.',
        },
      ],
    });
    expect(analyzed.ok).toBe(true);

    const resolved = await resolveReview({
      projectRoot: dir,
      runId: 'REV-301',
      findingId: 'F-001',
      disposition: 'waived',
      waiverReason: 'Accepted for internal demo module.',
      actor: { kind: 'human' },
    });
    expect(resolved.ok).toBe(true);

    const verified = await verifyReview(dir, 'REV-301');
    expect(verified.ok).toBe(true);
    if (verified.ok) expect(verified.value.status).toBe('passed');
  });

  it('returns CONTRACT_INVALID Result instead of throwing when collectReview runId is missing', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rev-missing-id-'));
    const res = await collectReview(dir, undefined as unknown as string);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('CONTRACT_INVALID');
  });

  it('resolves staged, uncommitted, and commit targets deterministically', async () => {
    const dir = await makeGitRepo();
    await fs.writeFile(path.join(dir, 'src', 'staged.ts'), 'export const s = 1;\n');
    await git(dir, 'add', 'src/staged.ts');
    await fs.writeFile(path.join(dir, 'src', 'unstaged.ts'), 'export const u = 1;\n');

    const staged = await startReview({ projectRoot: dir, runId: 'REV-302', target: 'staged' });
    expect(staged.ok).toBe(true);
    if (staged.ok) {
      expect(staged.value.headRef).toBe('INDEX');
      expect(staged.value.files).toEqual(['src/staged.ts']);
    }

    const uncommitted = await startReview({ projectRoot: dir, runId: 'REV-303', target: 'uncommitted' });
    expect(uncommitted.ok).toBe(true);
    if (uncommitted.ok) {
      expect(uncommitted.value.headRef).toBe('WORKING_TREE');
      expect(uncommitted.value.files).toEqual(['src/unstaged.ts']);
    }

    const commit = await startReview({ projectRoot: dir, runId: 'REV-304', target: 'commit', headRef: 'HEAD' });
    expect(commit.ok).toBe(true);
    if (commit.ok) {
      expect(commit.value.files).toEqual(['src/index.ts']);
    }
  });
});
