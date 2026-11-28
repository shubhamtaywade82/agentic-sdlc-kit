// packages/core/src/constitution/evaluate.test.ts
//
// End-to-end evaluation over a temporary repository: rule files on disk,
// a baseline on disk, and source files. Covers the fail-closed paths.

import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Baseline } from '@agentic-sdlc-kit/contracts';
import { writeBaseline } from './baseline.js';
import { evaluateConstitution } from './evaluate.js';
import { RULES_DIR_RELATIVE } from './rule-loader.js';

const SHA = 'abc1234';

function ruleYaml(id: string, overrides: Record<string, string> = {}): string {
  const base: Record<string, string> = {
    mode: 'blocking',
    status: 'active',
    kind: 'import-boundary',
    ...overrides,
  };
  const check =
    base['kind'] === 'import-boundary'
      ? `check:
  kind: import-boundary
  from: "@agentic-sdlc-kit/"
  allow:
    - "@agentic-sdlc-kit/contracts"
  deny:
    - "@agentic-sdlc-kit/**/dist/**"`
      : base['kind'] === 'guidance-only'
        ? 'check:\n  kind: guidance-only'
        : 'check:\n  kind: ast-grep\n  ruleFile: rules/x.yml';
  return `schemaVersion: 1
id: ${id}
title: t
statement: s
rationale: r
scope:
  paths:
    - "packages/core/src/**/*.ts"
  exclude:
    - "**/*.test.ts"
status: ${base['status']}
mode: ${base['mode']}
${check}
source: declared
confidence: 1
owner: architecture
`;
}

let root: string;
let rulesDir: string;

async function write(rel: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await writeFile(path.join(root, rel), text);
}

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-eval-'));
  rulesDir = path.join(root, RULES_DIR_RELATIVE);
  await mkdir(rulesDir, { recursive: true });
  await write('packages/core/src/clean.ts', "import x from '@agentic-sdlc-kit/contracts';\n");
  await write('packages/core/src/bad.ts', await readFile(new URL('./fixtures/core-imports-cli.txt', import.meta.url), 'utf8'));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const eval_ = (overrides: Partial<Parameters<typeof evaluateConstitution>[0]> = {}) =>
  evaluateConstitution({ projectRoot: root, stacks: [], ...overrides });

describe('evaluateConstitution', () => {
  it('reports no constitution as an explicit, passing, absent state', async () => {
    await rm(path.join(root, '.ai-kit'), { recursive: true, force: true });
    const res = await eval_();
    expect(res).toEqual({ ok: true, value: { rulesDirPresent: false, results: [], gate: 'passed' } });
  });

  it('fails the gate on a new blocking violation, with the file and line', async () => {
    await writeFile(path.join(rulesDir, 'ARCH-CORE-001.yml'), ruleYaml('ARCH-CORE-001'));
    const res = await eval_();
    expect(res.ok).toBe(true);
    if (!res.ok) {
      expect(res.value.gate).toBe('failed');
      const [result] = res.value.results;
      expect(result?.outcome).toBe('violations');
      expect(result?.violations[0]).toMatchObject({ path: 'packages/core/src/bad.ts', line: 1 });
    }
  });

  it('passes when the violation is accepted by the baseline', async () => {
    await writeFile(path.join(rulesDir, 'ARCH-CORE-001.yml'), ruleYaml('ARCH-CORE-001'));
    const first = await eval_({ ignoreBaseline: true });
    if (!first.ok) throw new Error('setup failed');
    const entries = first.value.results.flatMap((r) =>
      r.violations.map((v) => ({ ruleId: v.ruleId, path: v.path, fingerprint: v.fingerprint, count: 1 })),
    );
    const baseline: Baseline = {
      schemaVersion: 1,
      capturedAt: '2026-11-28T00:00:00.000Z',
      revision: SHA,
      entries,
    };
    expect((await writeBaseline(root, baseline)).ok).toBe(true);

    const res = await eval_();
    expect(res.ok && res.value.gate).toBe('passed');
    expect(res.ok && res.value.results[0]?.baselined).toBe(1);
  });

  it('a shadow-mode violation is reported but never gates', async () => {
    await writeFile(path.join(rulesDir, 'ARCH-CORE-001.yml'), ruleYaml('ARCH-CORE-001', { mode: 'shadow', status: 'proposed' }));
    const res = await eval_();
    expect(res.ok && res.value.gate).toBe('passed');
    expect(res.ok && res.value.results[0]?.outcome).toBe('violations');
  });

  it('blocks when a blocking rule has no adapter in this kit version', async () => {
    await writeFile(path.join(rulesDir, 'SEC-AST-001.yml'), ruleYaml('SEC-AST-001', { kind: 'ast-grep' }));
    const res = await eval_({ files: ['packages/core/src/clean.ts'] });
    expect(res.ok && res.value.gate).toBe('blocked');
    expect(res.ok && res.value.results[0]?.outcome).toBe('adapter-unavailable');
  });

  it('blocks when a rule cannot read a file it was asked to check', async () => {
    await writeFile(path.join(rulesDir, 'ARCH-CORE-001.yml'), ruleYaml('ARCH-CORE-001'));
    const res = await eval_({ files: ['packages/core/src/missing.ts'] });
    expect(res.ok && res.value.gate).toBe('blocked');
    expect(res.ok && res.value.results[0]?.outcome).toBe('adapter-error');
  });

  it('a guidance-only rule in shadow is not-evaluated and does not pass silently', async () => {
    await writeFile(
      path.join(rulesDir, 'DOC-GUIDE-001.yml'),
      ruleYaml('DOC-GUIDE-001', { mode: 'shadow', status: 'proposed', kind: 'guidance-only' }),
    );
    const res = await eval_({ files: ['packages/core/src/clean.ts'] });
    expect(res.ok && res.value.results[0]?.outcome).toBe('not-evaluated');
    expect(res.ok && res.value.gate).toBe('passed');
  });

  it('fails closed on an invalid rule file, naming it', async () => {
    await writeFile(path.join(rulesDir, 'ARCH-CORE-001.yml'), ruleYaml('ARCH-CORE-001'));
    await writeFile(path.join(rulesDir, 'broken.yml'), 'id: nope');
    const res = await eval_();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.details?.file).toBe('broken.yml');
  });

  it('fails closed on an unsafe changed-file path', async () => {
    await writeFile(path.join(rulesDir, 'ARCH-CORE-001.yml'), ruleYaml('ARCH-CORE-001'));
    expect((await eval_({ files: ['../escape.ts'] })).ok).toBe(false);
  });

  it('fails closed on an unreadable baseline', async () => {
    await writeFile(path.join(rulesDir, 'ARCH-CORE-001.yml'), ruleYaml('ARCH-CORE-001'));
    await mkdir(path.join(root, '.ai-kit', 'constitution', 'baseline.json'), { recursive: true });
    expect((await eval_()).ok).toBe(false);
  });

  it('does not follow or evaluate files under node_modules or dist', async () => {
    await writeFile(path.join(rulesDir, 'ARCH-CORE-001.yml'), ruleYaml('ARCH-CORE-001'));
    const bad = await readFile(new URL('./fixtures/core-imports-cli.txt', import.meta.url), 'utf8');
    await write('packages/core/node_modules/x/bad.ts', bad);
    await write('packages/core/dist/bad.ts', bad);
    const res = await eval_();
    const paths = res.ok ? res.value.results.flatMap((r) => r.violations.map((v) => v.path)) : [];
    expect(paths).toEqual(['packages/core/src/bad.ts']);
  });
});
