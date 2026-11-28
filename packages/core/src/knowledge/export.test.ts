// Cross-repository export (ADR-0027): opt-in, dry-run, secret-scanned, and nothing leaves.
import { access as fs_access, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EngineeringRuleSchema, type EngineeringRule } from '@agentic-sdlc-kit/contracts';
import { buildExportManifest, knowledgeExportDryRun } from './export.js';
import { RULES_DIR_RELATIVE } from '../constitution/rule-loader.js';

const rule = (id: string, overrides: Record<string, unknown> = {}): EngineeringRule =>
  EngineeringRuleSchema.parse({
    schemaVersion: 1, id, title: `${id} title`, statement: 'Services return a result object.', rationale: 'Keeps errors explicit.',
    scope: { paths: ['app/**'] }, status: 'active', mode: 'shadow', check: { kind: 'guidance-only' },
    source: 'human', confidence: 1, owner: 'o', ...overrides,
  });

describe('the export manifest', () => {
  it('shares nothing by default: rules are local unless marked shareable', () => {
    const m = buildExportManifest([rule('ARCH-A-001'), rule('ARCH-B-001')], 'tooling');
    expect(m.shared).toEqual([]);
    expect(m.keptLocal).toBe(2);
  });

  it('shares a shareable, clean rule', () => {
    const m = buildExportManifest([rule('ARCH-A-001', { shareable: true })], 'tooling');
    expect(m.shared).toEqual([{ id: 'ARCH-A-001', title: 'ARCH-A-001 title' }]);
  });

  it('refuses a shareable rule whose text contains a secret, naming the rule and not the secret', () => {
    const leaky = rule('ARCH-LEAK-001', {
      shareable: true,
      rationale: 'Use the key AKIAIOSFODNN7EXAMPLE for the bucket.',
    });
    const m = buildExportManifest([leaky], 'tooling');
    expect(m.shared).toEqual([]);
    expect(m.refused).toEqual([{ id: 'ARCH-LEAK-001', reason: 'the rationale matched a secret pattern' }]);
    expect(JSON.stringify(m)).not.toContain('AKIAIOSFODNN7EXAMPLE');
  });

  it('always reports zero files written and the count scanned', () => {
    const m = buildExportManifest([rule('ARCH-A-001'), rule('ARCH-B-001', { shareable: true })], 'tooling');
    expect(m.filesWritten).toBe(0);
    expect(m.scanned).toBe(2);
    expect(m.mode).toBe('dry-run');
  });
});

describe('knowledgeExportDryRun', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'kit-export-'));
    await mkdir(path.join(root, RULES_DIR_RELATIVE), { recursive: true });
    await writeFile(
      path.join(root, RULES_DIR_RELATIVE, 'ARCH-A-001.yml'),
      'schemaVersion: 1\nid: ARCH-A-001\ntitle: t\nstatement: s\nrationale: r\nscope:\n  paths:\n    - "app/**"\nstatus: active\nmode: shadow\ncheck:\n  kind: guidance-only\nsource: human\nconfidence: 1\nowner: o\nshareable: true\n',
    );
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('reads the rules and reports the shareable one, writing nothing', async () => {
    const res = await knowledgeExportDryRun(root, 'tooling');
    expect(res.ok && res.value.shared.map((s) => s.id)).toEqual(['ARCH-A-001']);
    await expect(fs_access(path.join(root, '.ai-kit', 'knowledge'))).rejects.toThrow();
  });

  it('refuses a namespace that is not a short kebab-case name', async () => {
    expect((await knowledgeExportDryRun(root, '../etc')).ok).toBe(false);
    expect((await knowledgeExportDryRun(root, 'Trading_Systems')).ok).toBe(false);
  });
});

