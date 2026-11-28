import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RuleExplanationSchema } from '@agentic-sdlc-kit/contracts';
import { explainRule } from './explain.js';
import { RULES_DIR_RELATIVE } from './rule-loader.js';

const run = promisify(execFile);
let root: string;

const ruleText = (statement: string): string => `schemaVersion: 1
id: ARCH-CORE-001
title: t
statement: "${statement}"
rationale: r
scope:
  paths:
    - "packages/core/src/**/*.ts"
status: active
mode: blocking
check:
  kind: import-boundary
  from: "@agentic-sdlc-kit/"
  allow:
    - "@agentic-sdlc-kit/contracts"
source: declared
confidence: 1
owner: architecture
`;

const git = (args: string[]) =>
  run('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: root });

async function commitAll(message: string): Promise<string> {
  await git(['add', '-A']);
  await git(['commit', '-q', '-m', message]);
  const { stdout } = await run('git', ['rev-parse', 'HEAD'], { cwd: root });
  return stdout.trim();
}

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-explain-'));
  await run('git', ['init', '-q'], { cwd: root });
  await mkdir(path.join(root, RULES_DIR_RELATIVE), { recursive: true });
  await mkdir(path.join(root, 'packages', 'core', 'src'), { recursive: true });
  await writeFile(path.join(root, 'packages', 'core', 'src', 'a.ts'), 'export {};\n');
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('explainRule', () => {
  it('reports the introducing and last-changing commits from git history', async () => {
    await writeFile(path.join(root, RULES_DIR_RELATIVE, 'ARCH-CORE-001.yml'), ruleText('first'));
    const introduced = await commitAll('add rule');
    await writeFile(path.join(root, RULES_DIR_RELATIVE, 'ARCH-CORE-001.yml'), ruleText('second'));
    const changed = await commitAll('tighten rule');

    const res = await explainRule(root, 'ARCH-CORE-001');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.introducedIn?.sha).toBe(introduced);
    expect(res.value.lastChangedIn?.sha).toBe(changed);
    expect(res.value.introducedIn?.subject).toBe('add rule');
    expect(res.value.matchedFiles).toBe(1);
    expect(RuleExplanationSchema.safeParse(res.value).success).toBe(true);
  });

  it('reports null history for an uncommitted rule, never a guess', async () => {
    await writeFile(path.join(root, RULES_DIR_RELATIVE, 'ARCH-CORE-001.yml'), ruleText('draft'));
    const res = await explainRule(root, 'ARCH-CORE-001');
    expect(res.ok && res.value.introducedIn).toBeNull();
    expect(res.ok && res.value.lastChangedIn).toBeNull();
  });

  it('fails for an unknown rule id', async () => {
    const res = await explainRule(root, 'NOPE-001');
    expect(res.ok).toBe(false);
  });
});
