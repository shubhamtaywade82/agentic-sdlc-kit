// The linter adapter's path rules. These reproduce the macOS CI failure on Linux: the project root
// is reached through a symlink, and the tool reports the resolved (real) path. A silent miss here
// turns a violation into a pass, so each rule below must hold.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineeringRule } from '@agentic-sdlc-kit/contracts';
import { linterAdapter } from './linter.js';

let base: string;
beforeEach(async () => {
  base = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-linter-paths-'));
});
afterEach(async () => {
  await fs.rm(base, { recursive: true, force: true });
});

const rule = (): EngineeringRule =>
  ({
    schemaVersion: 1, id: 'LINT-EVAL-001', title: 't', statement: 's', rationale: 'r',
    scope: { stacks: [], paths: ['src/**/*.ts'], exclude: [] }, status: 'active', mode: 'blocking',
    check: { kind: 'linter', tool: 'eslint', ruleId: 'no-eval' }, source: 'human', confidence: 1, evidence: [], owner: 'o', supersedes: [],
  }) as unknown as EngineeringRule;

/**
 * A project at `real` (src/a.ts present) reached through a symlink `link`. The fake eslint prints
 * `json(real)` and exits; `json` receives the real directory so it can report resolved paths.
 */
async function project(json: (real: string) => unknown): Promise<{ real: string; link: string }> {
  const real = path.join(base, 'real');
  await fs.mkdir(path.join(real, 'src'), { recursive: true });
  await fs.mkdir(path.join(real, 'node_modules', '.bin'), { recursive: true });
  await fs.writeFile(path.join(real, 'src', 'a.ts'), 'eval(1)\n');
  const exe = path.join(real, 'node_modules', '.bin', 'eslint');
  await fs.writeFile(exe, `#!/bin/sh\ncat <<'JSON'\n${JSON.stringify(json(real))}\nJSON\nexit 1\n`);
  await fs.chmod(exe, 0o755);
  const link = path.join(base, 'link');
  await fs.symlink(real, link);
  return { real, link };
}

const req = (projectRoot: string, files = ['src/a.ts']) => ({
  projectRoot, rule: rule(), files, timeoutMs: 30_000, maxOutputBytes: 1_000_000,
});

describe('symlinked project roots (the macOS CI failure)', () => {
  it('a finding reported at the resolved path is found through the symlink', async () => {
    const { link } = await project((real) => [
      { filePath: path.join(real, 'src', 'a.ts'), messages: [{ ruleId: 'no-eval', line: 1, message: 'eval' }] },
    ]);
    const out = await linterAdapter.run(req(link));
    expect(out.ok && out.violations.map((v) => [v.path, v.line])).toEqual([['src/a.ts', 1]]);
  });
});

describe('coverage: a requested file the tool did not list was not linted', () => {
  it('an error, not a clean run, when ESLint does not list a requested file', async () => {
    const { real, link } = await project(() => []);
    await fs.writeFile(path.join(real, 'src', 'b.ts'), 'const b = 1\n');
    const out = await linterAdapter.run(req(link, ['src/a.ts', 'src/b.ts']));
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.outcome).toBe('adapter-error');
      expect(out.detail).toMatch(/did not report on src\/a\.ts/);
    }
  });

  it('a listed file with no messages is clean, which is different from not listed', async () => {
    const { link } = await project((real) => [{ filePath: path.join(real, 'src', 'a.ts'), messages: [] }]);
    expect(await linterAdapter.run(req(link))).toEqual({ ok: true, violations: [] });
  });
});

describe('a finding outside the project is an error, never dropped', () => {
  it('reports the outside path as an error, even when the in-scope file is listed', async () => {
    const { link } = await project((real) => [
      { filePath: '/etc/passwd', messages: [{ ruleId: 'no-eval', line: 1, message: 'eval' }] },
      { filePath: path.join(real, 'src', 'a.ts'), messages: [] },
    ]);
    const out = await linterAdapter.run(req(link));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.detail).toMatch(/outside the project/);
  });
});
