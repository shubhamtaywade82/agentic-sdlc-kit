import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { beforeEach, describe, expect, it } from 'vitest';
import { serializeProfileYaml, verifyJournal } from '@agentic-sdlc-kit/core';
import { createDispatcher } from '../application/dispatcher.js';
import { nextCommand } from './next.js';
import { reviewCommand } from './review.js';
import type { Command, CommandResult } from './types.js';

const execFileAsync = promisify(execFile);

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', ['-C', cwd, ...args]);
  return stdout.trim();
}

async function runCli(
  cmd: Command,
  cwd: string,
  argv: string[],
): Promise<{ res: CommandResult; out: string; err: string }> {
  let out = '';
  let err = '';
  const res = await cmd.run({
    argv,
    cwd,
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { res, out, err };
}

async function makeRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rev-cmd-'));
  await git(dir, 'init', '-b', 'main');
  await git(dir, 'config', 'user.email', 'test@example.com');
  await git(dir, 'config', 'user.name', 'Tester');
  await fs.mkdir(path.join(dir, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(dir, '.ai-kit', 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'cli-test',
      stack: ['node-typescript'],
      commands: { test: [['node', '-e', 'process.exit(0)']] },
    }),
  );
  await fs.mkdir(path.join(dir, 'src'), { recursive: true });
  await fs.writeFile(path.join(dir, 'src', 'app.ts'), 'export const x = 1;\n');
  await git(dir, 'add', '.');
  await git(dir, 'commit', '-m', 'init');
  await git(dir, 'checkout', '-b', 'feat/rev');
  await fs.writeFile(path.join(dir, 'src', 'app.ts'), 'export const x = 2;\n');
  await git(dir, 'add', 'src/app.ts');
  await git(dir, 'commit', '-m', 'update');
  return dir;
}

describe('kit review command', () => {
  // A host declared in the surrounding environment must not turn the human
  // waiver below into an agent one; the agent case declares it with --host.
  beforeEach(() => {
    delete process.env['KIT_HOST'];
  });
  it('registers review in the CLI dispatcher', () => {
    const { registry } = createDispatcher();
    expect(registry.get('review')).toBeDefined();
  });

  it('drives a complete review loop and integrates with kit next and journal', async () => {
    const dir = await makeRepo();

    const s = await runCli(reviewCommand, dir, ['REV-401', 'start', '--base', 'main', '--json']);
    expect(s.res.exitCode).toBe(0);
    expect(JSON.parse(s.out).stage).toBe('collect');

    const n1 = await runCli(nextCommand, dir, ['REV-401', '--json']);
    expect(n1.res.exitCode).toBe(0);
    expect(JSON.parse(n1.out).requiredAction).toBe('review.collect');

    const c = await runCli(reviewCommand, dir, ['REV-401', 'collect', '--json']);
    expect(c.res.exitCode).toBe(0);
    expect(JSON.parse(c.out).state.stage).toBe('analyze');

    // Kit scratch lives under .ai-kit/state, which the content fingerprint excludes. Writing it at the
    // repository root would add reviewable content after collection and correctly refuse verification.
    await fs.mkdir(path.join(dir, '.ai-kit', 'state'), { recursive: true });
    const findingsFile = path.join(dir, '.ai-kit', 'state', 'findings.json');
    await fs.writeFile(
      findingsFile,
      JSON.stringify([
        {
          id: 'F-001',
          severity: 'P1',
          axis: 'standards',
          classification: 'security',
          adjudication: 'confirmed',
          disposition: 'open',
          tool: 'agent',
          location: { path: 'src/app.ts', line: 1 },
          title: 'Unvalidated export',
          scenario: 'Exposed symbol.',
          impact: 'Leak.',
          evidence: 'Line 1.',
          evidenceRefs: ['src/app.ts:1'],
          action: 'Restrict export.',
        },
      ]),
    );

    const a = await runCli(reviewCommand, dir, [
      'REV-401',
      'analyze',
      '--findings',
      findingsFile,
      '--standards',
      '1 P1 security finding.',
      '--spec-assessment',
      'No spec.',
      '--json',
    ]);
    expect(a.res.exitCode).toBe(0);
    expect(JSON.parse(a.out).stage).toBe('resolve');

    const badWaive = await runCli(reviewCommand, dir, ['REV-401', 'resolve', 'F-001', '--waive']);
    expect(badWaive.res.exitCode).toBe(2);

    // A declared host is an agent, and an agent may request a fix but never authorize a waiver.
    const agentWaive = await runCli(reviewCommand, dir, [
      'REV-401',
      'resolve',
      'F-001',
      '--waive',
      '--reason',
      'Intentional public export.',
      '--host',
      'claude-code',
    ]);
    expect(agentWaive.res.exitCode).not.toBe(0);
    expect(agentWaive.out + agentWaive.err).toContain('waiver.requires-human');

    const okWaive = await runCli(reviewCommand, dir, [
      'REV-401',
      'resolve',
      'F-001',
      '--waive',
      '--reason',
      'Intentional public export.',
      '--json',
    ]);
    expect(okWaive.res.exitCode).toBe(0);

    const v = await runCli(reviewCommand, dir, ['REV-401', 'verify', '--json']);
    expect(v.res.exitCode).toBe(0);
    expect(JSON.parse(v.out).status).toBe('passed');

    const st = await runCli(reviewCommand, dir, ['REV-401', 'status', '--json']);
    expect(st.res.exitCode).toBe(0);
    expect(JSON.parse(st.out).stage).toBe('completed');

    // review-status/1: the verdict and gate the pane reads, from the same journal the feature gate reads.
    const vd = await runCli(reviewCommand, dir, ['REV-401', 'verdict', '--json']);
    expect(vd.res.exitCode).toBe(0);
    expect(JSON.parse(vd.out)).toMatchObject({
      schemaVersion: 1,
      runId: 'REV-401',
      verdict: 'passed',
      freshness: 'fresh',
      gateOpen: true,
      reason: null,
    });
    const none = await runCli(reviewCommand, dir, ['REV-NEVER', 'verdict', '--json']);
    expect(none.res.exitCode).toBe(0);
    expect(JSON.parse(none.out)).toMatchObject({ verdict: 'none', freshness: 'none', gateOpen: false });

    const j = await verifyJournal(dir, 'REV-401');
    expect(j.ok).toBe(true);
  });

  it('catches unexpected filesystem errors cleanly and returns exitCode 1', async () => {
    const filePath = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rev-err-')), 'not-a-dir');
    await fs.writeFile(filePath, 'x');
    const out = await runCli(reviewCommand, filePath, ['REV-402', 'start']);
    expect(out.res.exitCode).toBe(1);
    expect(out.err).toContain('kit review:');
  });

  it('supports --target staged and rejects unknown --target with exitCode 2', async () => {
    const dir = await makeRepo();
    await fs.writeFile(path.join(dir, 'src', 'only-staged.ts'), 'export const s = 1;\n');
    await git(dir, 'add', 'src/only-staged.ts');
    const bad = await runCli(reviewCommand, dir, ['REV-403', 'start', '--target', 'bogus']);
    expect(bad.res.exitCode).toBe(2);
    const ok = await runCli(reviewCommand, dir, ['REV-403', 'start', '--target', 'staged', '--json']);
    expect(ok.res.exitCode).toBe(0);
    expect(JSON.parse(ok.out).files).toEqual(['src/only-staged.ts']);
  });
});
