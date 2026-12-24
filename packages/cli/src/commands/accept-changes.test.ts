// packages/cli/src/commands/accept-changes.test.ts
//
// `kit accept-changes` (PORT-1, ADR-0033): human-only re-lock of a
// feature's acceptance criteria.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { exemptFeatureFromClarification } from '@agentic-sdlc-kit/testing';
import {
  readCriteriaLock,
  scaffoldSpecification,
  serializeProfileYaml,
  startFeatureRun,
} from '@agentic-sdlc-kit/core';
import { acceptChangesCommand } from './accept-changes.js';
import type { CommandContext } from './types.js';

const makeCtx = (
  argv: string[],
  cwd: string,
): CommandContext & { out: string[]; err: string[] } => {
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
};

const ROOTS: string[] = [];

afterAll(async () => {
  await Promise.allSettled(ROOTS.map((r) => fs.rm(r, { recursive: true, force: true })));
});

afterEach(() => {
  delete process.env['KIT_HOST'];
});

async function setupProject(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-accept-'));
  await exemptFeatureFromClarification(root, 'FEATURE-001');
  ROOTS.push(root);

  await fs.mkdir(path.join(root, '.git'), { recursive: true });
  await fs.writeFile(path.join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');

  // A real script file — the kit's WF-02 guard correctly refuses inline
  // `node -e` fabrication, so fixtures must point at a file on disk.
  const script = path.join(root, 'check.js');
  await fs.writeFile(
    script,
    [
      'const fs = require("node:fs");',
      `const marker = ${JSON.stringify(path.join(root, '.done'))};`,
      'if (!fs.existsSync(marker)) {',
      '  console.error("AssertionError: expected marker to exist");',
      '  process.exit(1);',
      '}',
      'process.exit(0);',
    ].join('\n'),
  );

  const aiKit = path.join(root, '.ai-kit');
  await fs.mkdir(aiKit, { recursive: true });
  await fs.writeFile(
    path.join(aiKit, 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'cli-accept-app',
      stack: ['node-typescript'],
      commands: { test: [['node', script]] },
    }),
  );

  await scaffoldSpecification({
    id: 'FEATURE-001',
    title: 'RBAC System',
    targetDir: path.join(root, 'docs', 'specifications', 'features'),
  });

  await writePlan(root, ['TASK-001 works']);
  return root;
}

async function writePlan(root: string, criteria: readonly string[]): Promise<void> {
  const planDir = path.join(root, 'docs', 'plans', 'FEATURE-001');
  await fs.mkdir(planDir, { recursive: true });
  await fs.writeFile(
    path.join(planDir, 'plan.json'),
    JSON.stringify(
      {
        featureId: 'FEATURE-001',
        tasks: [
          {
            id: 'TASK-001',
            description: 'Implement role models',
            acceptanceCriteria: [...criteria],
            verification: {
              command: ['node', path.join(root, 'check.js')],
              expectedStatus: 'passed',
            },
            dependencies: [],
            likelyFiles: ['src/roles.ts'],
            estimatedScope: 's',
            risk: 'low',
          },
        ],
        edges: [],
        verticalSlices: [['TASK-001']],
      },
      null,
      2,
    ),
  );
}

async function startRun(root: string): Promise<void> {
  const res = await startFeatureRun({ featureId: 'FEATURE-001', projectRoot: root });
  if (!res.ok) throw new Error(`start failed: ${res.error.message}`);
}

describe('kit accept-changes', () => {
  it('prints help on --help', async () => {
    const ctx = makeCtx(['--help'], '/tmp');
    const res = await acceptChangesCommand.run(ctx);
    expect(res.exitCode).toBe(0);
    expect(ctx.out.join('')).toContain('Usage: kit accept-changes');
  });

  it('fails without a feature id', async () => {
    const ctx = makeCtx([], '/tmp');
    const res = await acceptChangesCommand.run(ctx);
    expect(res.exitCode).toBe(1);
    expect(ctx.err.join('')).toContain('missing required feature identifier');
  });

  it('refuses an agent-declared invocation with exit 3 (HUMAN_ONLY)', async () => {
    const root = await setupProject();
    await startRun(root);
    await writePlan(root, ['TASK-001 works', 'extra criterion']);

    const byEnv = makeCtx(['FEATURE-001'], root);
    process.env['KIT_HOST'] = 'claude-code';
    const resEnv = await acceptChangesCommand.run(byEnv);
    expect(resEnv.exitCode).toBe(3);
    expect(ctxErrText(byEnv)).toContain('HUMAN_ONLY');

    const byFlag = makeCtx(['FEATURE-001', '--host', 'cursor'], root);
    const resFlag = await acceptChangesCommand.run(byFlag);
    expect(resFlag.exitCode).toBe(3);
    expect(ctxErrText(byFlag)).toContain('HUMAN_ONLY');
  });

  it('previews drift without re-locking', async () => {
    const root = await setupProject();
    await startRun(root);
    const before = (await readCriteriaLock(root, 'FEATURE-001')).value;
    await writePlan(root, ['TASK-001 works', 'extra criterion']);

    const ctx = makeCtx(['FEATURE-001', '--preview'], root);
    const res = await acceptChangesCommand.run(ctx);
    expect(res.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('Preview');
    expect(text).toContain('+ extra criterion');
    expect(text).toContain('nothing written');

    const after = (await readCriteriaLock(root, 'FEATURE-001')).value;
    expect(after?.lockHash).toBe(before?.lockHash);
  });

  it('accepts drift from a human terminal: re-locks and journals', async () => {
    const root = await setupProject();
    await startRun(root);
    const before = (await readCriteriaLock(root, 'FEATURE-001')).value;
    await writePlan(root, ['TASK-001 works', 'extra criterion']);

    const ctx = makeCtx(['FEATURE-001'], root);
    const res = await acceptChangesCommand.run(ctx);
    expect(res.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('re-locked');
    expect(text).toContain('criteria.accepted');

    const after = (await readCriteriaLock(root, 'FEATURE-001')).value;
    expect(after?.lockHash).not.toBe(before?.lockHash);
    expect(after?.entries[0]?.criteria).toEqual(['TASK-001 works', 'extra criterion']);
  });

  it('spells out control characters that a plan parse error quotes', async () => {
    const root = await setupProject();
    await startRun(root);
    await fs.writeFile(
      path.join(root, 'docs', 'plans', 'FEATURE-001', 'plan.json'),
      '{"tasks": \u001b}\n',
    );
    const ctx = makeCtx(['FEATURE-001', '--preview'], root);
    const res = await acceptChangesCommand.run(ctx);
    expect(res.exitCode).toBe(1);
    expect(ctxErrText(ctx)).not.toContain('\u001b');
    expect(ctxErrText(ctx)).toContain('\\u001b');
  });

  it('spells out control characters in the declared host of a HUMAN_ONLY refusal', async () => {
    const root = await setupProject();
    await startRun(root);
    const ctx = makeCtx(['FEATURE-001', '--host', 'cur\u001b[2Jsor'], root);
    const res = await acceptChangesCommand.run(ctx);
    expect(res.exitCode).toBe(3);
    expect(ctxErrText(ctx)).not.toContain('\u001b');
    expect(ctxErrText(ctx)).toContain('cur\\u001b[2Jsor');
  });

  it('a spec change outside the criteria moves only the spec pin, and the report says so', async () => {
    const root = await setupProject();
    await startRun(root);
    const note = path.join(root, 'docs', 'specifications', 'features', 'FEATURE-001', 'NOTES.md');
    await fs.writeFile(note, 'A deliberate note added mid-run.\n');

    const preview = makeCtx(['FEATURE-001', '--preview'], root);
    expect((await acceptChangesCommand.run(preview)).exitCode).toBe(0);
    expect(preview.out.join('')).toContain(
      'Preview — control pins drift for FEATURE-001 (nothing written): spec.',
    );

    const ctx = makeCtx(['FEATURE-001', '--json'], root);
    const res = await acceptChangesCommand.run(ctx);
    expect(res.exitCode).toBe(0);
    const parsed = JSON.parse(ctx.out.join('')) as { controlPlane: { changed: string[] } | null };
    expect(parsed.controlPlane?.changed).toEqual(['spec']);
  });

  it('reports a no-op when the lock already matches', async () => {
    const root = await setupProject();
    await startRun(root);

    const ctx = makeCtx(['FEATURE-001'], root);
    const res = await acceptChangesCommand.run(ctx);
    expect(res.exitCode).toBe(0);
    expect(ctx.out.join('')).toContain('nothing to accept');
  });

  it('fails honestly when nothing was ever locked', async () => {
    const root = await setupProject();
    // No `start`: grooming owns the initial lock.
    const ctx = makeCtx(['FEATURE-001'], root);
    const res = await acceptChangesCommand.run(ctx);
    expect(res.exitCode).toBe(1);
    expect(ctxErrText(ctx)).toContain('no criteria lock exists');
  });

  it('emits machine-readable output with --json', async () => {
    const root = await setupProject();
    await startRun(root);
    await writePlan(root, ['TASK-001 works', 'extra criterion']);

    const ctx = makeCtx(['FEATURE-001', '--json'], root);
    const res = await acceptChangesCommand.run(ctx);
    expect(res.exitCode).toBe(0);
    const parsed = JSON.parse(ctx.out.join('')) as {
      featureId: string;
      drift: Array<{ taskId: string; kind: string }>;
      lockHash: string;
      preview: boolean;
    };
    expect(parsed.featureId).toBe('FEATURE-001');
    expect(parsed.drift).toEqual([{ taskId: 'TASK-001', kind: 'criteria-changed' }]);
    expect(parsed.lockHash).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.preview).toBe(false);
  });
});

function ctxErrText(ctx: { err: string[] }): string {
  return ctx.err.join('');
}
