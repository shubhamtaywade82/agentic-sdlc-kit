// packages/core/src/workflows/workflows.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { scaffoldGreenfieldApp } from './app-workflow.js';
import { scaffoldSpecification } from '../specification/scaffolder.js';
import { startFeatureRun } from './feature-workflow.js';
import { featureRunPath } from './tdd-run-store.js';
import { exemptionPath } from '../elicitation/clarification.js';

/** The fixture feature predates the clarification gate: a human exemption stands in for its answers. */
async function exemptFromClarification(root: string, featureId: string): Promise<void> {
  const file = exemptionPath(root, featureId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = { schemaVersion: 1, featureId, reason: 'fixture predates the gate', exemptedBy: 'human' };
  await fs.writeFile(file, JSON.stringify(body));
}

describe('scaffoldGreenfieldApp (M8)', () => {
  it('scaffolds a complete greenfield application repository', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-app-test-'));
    try {
      const res = await scaffoldGreenfieldApp({
        name: 'market-maker',
        targetDir: tmp,
        stack: 'node-typescript',
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.name).toBe('market-maker');
        const profileStat = await fs.stat(res.value.profilePath);
        expect(profileStat.isFile()).toBe(true);
        const adrStat = await fs.stat(res.value.adrPath);
        expect(adrStat.isFile()).toBe(true);
      }
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('refuses to overwrite a corrupted feature run state file in startFeatureRun', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-corrupt-run-'));
    try {
      await exemptFromClarification(tmp, 'FEATURE-001');
      await fs.mkdir(path.join(tmp, '.ai-kit'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, '.ai-kit', 'project.yml'),
        'schemaVersion: 1\nname: x\nstack: [node-typescript]\ncommands:\n  test:\n    - [node, -e, process.exit(0)]\n',
      );
      await scaffoldSpecification({
        id: 'FEATURE-001',
        title: 'Corrupt State Guard',
        targetDir: path.join(tmp, 'docs', 'specifications', 'features'),
      });
      await fs.mkdir(path.join(tmp, 'docs', 'plans', 'FEATURE-001'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, 'docs', 'plans', 'FEATURE-001', 'plan.json'),
        JSON.stringify({
          featureId: 'FEATURE-001',
          // WF-02: the verification command must be real and file-targeted —
          // an inline-eval no-op (the old fixture) is now refused at plan
          // validation, before this test's subject (corrupt-state refusal)
          // is reached. Point it at the task's own likelyFiles.
          tasks: [{ id: 'TASK-001', description: 'd', acceptanceCriteria: ['ACC-001'], verification: { command: ['node', '--test', 'a.test.ts'], expectedStatus: 'passed' }, dependencies: [], likelyFiles: ['a.ts', 'a.test.ts'], estimatedScope: 's', risk: 'low' }],
          edges: [],
          verticalSlices: [['TASK-001']],
        }),
      );
      const runPath = featureRunPath(tmp, 'FEATURE-001');
      await fs.mkdir(path.dirname(runPath), { recursive: true });
      await fs.writeFile(runPath, '{corrupted json', 'utf8');
      const res = await startFeatureRun({ featureId: 'FEATURE-001', projectRoot: tmp });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.message).toContain('Corrupted');
      expect(await fs.readFile(runPath, 'utf8')).toBe('{corrupted json');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});
