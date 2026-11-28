// packages/core/src/context/project-context.test.ts
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectContextSchema, type ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { serializeProfileYaml } from '../project-profile/index.js';
import { recordLastVerify } from '../constitution/last-verify.js';
import { RULES_DIR_RELATIVE } from '../constitution/rule-loader.js';
import { projectContext } from './project-context.js';

const run = promisify(execFile);
let root: string;

const RULE = `schemaVersion: 1
id: ARCH-CORE-001
title: t
statement: "core imports only contracts"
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

const profile = (overrides: Partial<ProjectProfile> = {}): ProjectProfile => ({
  schemaVersion: 1,
  name: 'client-api',
  stack: ['ruby-rails'],
  commands: {},
  ...overrides,
});

async function writeProfile(p: ProjectProfile): Promise<void> {
  await mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await writeFile(path.join(root, '.ai-kit', 'project.yml'), serializeProfileYaml(p));
}

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-context-'));
  await mkdir(path.join(root, 'packages', 'core', 'src'), { recursive: true });
  await writeFile(path.join(root, 'packages', 'core', 'src', 'a.ts'), 'export {};\n');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('projectContext', () => {
  it('reports the project without task rules when no files are given, and says so', async () => {
    await writeProfile(profile());
    const res = await projectContext(root);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.project.name).toBe('client-api');
    expect(res.value.rules).toEqual([]);
    expect(res.value.constitution.gate).toBeNull();
    expect(res.value.notes.join('\n')).toContain('not evaluated');
    expect(ProjectContextSchema.safeParse(res.value).success).toBe(true);
  });

  it('returns the applicable rules and the gate for the given files', async () => {
    await writeProfile(profile({ stack: ['node-typescript'] }));
    await mkdir(path.join(root, RULES_DIR_RELATIVE), { recursive: true });
    await writeFile(path.join(root, RULES_DIR_RELATIVE, 'ARCH-CORE-001.yml'), RULE);
    const res = await projectContext(root, { files: ['packages/core/src/a.ts'] });
    expect(res.ok && res.value.rules.map((r) => r.id)).toEqual(['ARCH-CORE-001']);
    expect(res.ok && res.value.constitution.gate).toBe('passed');
    expect(res.ok && res.value.constitution.present).toBe(true);
  });

  it('reflects constitution.required from the project profile', async () => {
    await writeProfile(profile({ constitution: { required: true } }));
    const res = await projectContext(root);
    expect(res.ok && res.value.constitution.required).toBe(true);
  });

  it('reports no constitution as absent, with a null gate', async () => {
    await writeProfile(profile());
    const res = await projectContext(root, { files: ['packages/core/src/a.ts'] });
    expect(res.ok && res.value.constitution.present).toBe(false);
    expect(res.ok && res.value.constitution.gate).toBeNull();
  });

  it('reports the last recorded verification', async () => {
    await writeProfile(profile());
    await recordLastVerify(root, { schemaVersion: 1, runId: 'run-9', status: 'failed', checks: [{ id: 'test', status: 'failed' }] });
    const res = await projectContext(root);
    expect(res.ok && res.value.verification?.status).toBe('failed');
  });

  it('filters patterns to the stacks in scope', async () => {
    await writeProfile(profile({ stack: ['node-typescript'] }));
    const dir = path.join(root, '.ai-kit', 'constitution', 'patterns');
    await mkdir(dir, { recursive: true });
    const pattern = (id: string, stack: string): string => `schemaVersion: 1
id: ${id}
name: ${id}
category: architecture
problem: p
whenToUse: [x]
whenNotToUse: [y]
simplerAlternatives: [z]
structure: s
tradeOffs: []
examples:
  - stack: ${stack}
    path: a.rb
testingStrategy: t
relatedPatterns: []
antiPatterns: []
`;
    await writeFile(path.join(dir, 'rails.yml'), pattern('rails-only', 'ruby-rails'));
    await writeFile(path.join(dir, 'node.yml'), pattern('node-only', 'node-typescript'));
    const res = await projectContext(root);
    expect(res.ok && res.value.patterns.map((p) => p.id)).toEqual(['node-only']);
  });

  it('fails closed on an invalid project profile', async () => {
    await mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await writeFile(path.join(root, '.ai-kit', 'project.yml'), 'schemaVersion: 1\nbogus: true\n');
    expect((await projectContext(root)).ok).toBe(false);
  });

  it('is read-only: it writes nothing', async () => {
    await writeProfile(profile());
    const before = await run('find', [root, '-type', 'f']).then((r) => r.stdout);
    await projectContext(root, { files: ['packages/core/src/a.ts'] });
    expect(await run('find', [root, '-type', 'f']).then((r) => r.stdout)).toBe(before);
  });
});
