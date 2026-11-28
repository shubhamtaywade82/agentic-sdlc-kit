// The process-backed rule adapters (roadmap Phase 4A). Deterministic failure modes use fake
// binaries placed in the project's node_modules/.bin, which the resolver prefers. Live tests run
// only where the real tool is installed and say so when they skip.

import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, realpath, rm, writeFile, chmod } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineeringRule } from '@agentic-sdlc-kit/contracts';
import { astGrepAdapter } from './ast-grep.js';
import { linterAdapter, sameRule, TOOLS } from './linter.js';

const hasTool = (name: string): boolean => {
  try {
    execFileSync(name, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

let root: string;
let savedPath: string | undefined;

beforeEach(async () => {
  // Tools print resolved paths (macOS: /var is a link to /private/var), so the fixture root is
  // resolved too: fake output then matches what a real tool prints from the resolved root.
  root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'kit-adapters-')));
  await mkdir(path.join(root, 'node_modules', '.bin'), { recursive: true });
  await mkdir(path.join(root, 'rules'), { recursive: true });
  await mkdir(path.join(root, 'src'), { recursive: true });
  await writeFile(path.join(root, 'rules', 'no-eval.yml'), 'id: no-eval\nlanguage: TypeScript\nrule:\n  pattern: eval($A)\nmessage: m\nseverity: error\n');
  await writeFile(path.join(root, 'src', 'a.ts'), 'const z = 1\nconst y = eval("1")\n');
  savedPath = process.env['PATH'];
});
afterEach(async () => {
  process.env['PATH'] = savedPath;
  await rm(root, { recursive: true, force: true });
});

/** A fake executable in the project's node_modules/.bin. Body is a POSIX shell script. */
async function fakeTool(name: string, body: string): Promise<void> {
  const file = path.join(root, 'node_modules', '.bin', name);
  await writeFile(file, `#!/bin/sh\n${body}\n`);
  await chmod(file, 0o755);
}

function astRule(ruleFile = 'rules/no-eval.yml'): EngineeringRule {
  return {
    schemaVersion: 1, id: 'AST-EVAL-001', title: 't', statement: 's', rationale: 'r',
    scope: { stacks: [], paths: ['src/**/*.ts'], exclude: [] },
    status: 'active', mode: 'blocking', check: { kind: 'ast-grep', ruleFile },
    source: 'human', confidence: 1, evidence: [], owner: 'o', supersedes: [],
  } as EngineeringRule;
}

function lintRule(tool: string, ruleId: string): EngineeringRule {
  return { ...astRule(), id: 'LINT-EVAL-001', check: { kind: 'linter', tool, ruleId } } as unknown as EngineeringRule;
}

const req = (rule: EngineeringRule, timeoutMs = 30_000) => ({
  projectRoot: root, rule, files: ['src/a.ts'], timeoutMs, maxOutputBytes: 1_000_000,
});

describe('ast-grep adapter', () => {
  it('refuses the sg binary: a different tool with the same name is unavailable, not clean', async () => {
    await fakeTool('ast-grep', 'echo "usage: sg group [[-c] command]"');
    const out = await astGrepAdapter.run(req(astRule()));
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.outcome).toBe('adapter-unavailable');
      expect(out.detail).toContain('not ast-grep');
    }
  });

  it('turns matches into violations with a 1-based line and a fingerprint', async () => {
    await fakeTool(
      'ast-grep',
      `case "$1" in --version) echo "ast-grep 0.51.2";; scan) echo '[{"file":"src/a.ts","text":"eval(\\"1\\")","message":"eval is forbidden","range":{"start":{"line":1,"column":10}}}]';; esac`,
    );
    const out = await astGrepAdapter.run(req(astRule()));
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.violations).toHaveLength(1);
      expect(out.violations[0]).toMatchObject({ ruleId: 'AST-EVAL-001', path: 'src/a.ts', line: 2 });
      expect(out.violations[0]?.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('an empty match list is a clean run', async () => {
    await fakeTool('ast-grep', 'case "$1" in --version) echo "ast-grep 0.51.2";; scan) echo "[]";; esac');
    const out = await astGrepAdapter.run(req(astRule()));
    expect(out).toEqual({ ok: true, violations: [] });
  });

  it('output that is not a match list is an error, never zero violations', async () => {
    await fakeTool('ast-grep', 'case "$1" in --version) echo "ast-grep 0.51.2";; scan) echo "garbage";; esac');
    const out = await astGrepAdapter.run(req(astRule()));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.outcome).toBe('adapter-error');
  });

  it('an unexpected exit status is an error', async () => {
    await fakeTool('ast-grep', 'case "$1" in --version) echo "ast-grep 0.51.2";; scan) echo "bad rule" >&2; exit 8;; esac');
    const out = await astGrepAdapter.run(req(astRule()));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.outcome).toBe('adapter-error');
  });

  it('a scan that outlives its timeout is timed-out', async () => {
    await fakeTool('ast-grep', 'case "$1" in --version) echo "ast-grep 0.51.2";; scan) sleep 30;; esac');
    const out = await astGrepAdapter.run(req(astRule(), 500));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.outcome).toBe('timed-out');
  });

  it('a missing binary is unavailable', async () => {
    process.env['PATH'] = '';
    const out = await astGrepAdapter.run(req(astRule()));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.outcome).toBe('adapter-unavailable');
  });

  it('a rule file outside the project is refused even if the contract was bypassed', async () => {
    const out = await astGrepAdapter.run(req(astRule('../outside.yml')));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.outcome).toBe('adapter-error');
  });

  it.skipIf(!hasTool('ast-grep'))('live: the real ast-grep finds the eval (skipped when ast-grep is not installed)', async () => {
    const out = await astGrepAdapter.run(req(astRule()));
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.violations.map((v) => v.line)).toEqual([2]);
  });
});

describe('linter adapter', () => {
  it('a tool outside the registry is unavailable', async () => {
    const out = await linterAdapter.run(req(lintRule('curl', 'x')));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.outcome).toBe('adapter-unavailable');
  });

  it('a missing linter binary is unavailable', async () => {
    process.env['PATH'] = '';
    const out = await linterAdapter.run(req(lintRule('eslint', 'no-eval')));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.outcome).toBe('adapter-unavailable');
  });

  it('non-JSON linter output is an error, never zero findings', async () => {
    await fakeTool('eslint', 'echo "Oops: config error"; exit 2');
    const out = await linterAdapter.run(req(lintRule('eslint', 'no-eval')));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.outcome).toBe('adapter-error');
  });

  it('keeps only findings for the rule id, inside the rule files', async () => {
    const json = JSON.stringify([
      { filePath: path.join(root, 'src', 'a.ts'), messages: [{ ruleId: 'no-eval', line: 2, message: 'eval', severity: 2 }, { ruleId: 'no-var', line: 1, message: 'var', severity: 2 }] },
      { filePath: path.join(root, 'src', 'other.ts'), messages: [{ ruleId: 'no-eval', line: 1, message: 'eval', severity: 2 }] },
    ]);
    await fakeTool('eslint', `echo '${json}'; exit 1`);
    const out = await linterAdapter.run(req(lintRule('eslint', 'no-eval')));
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.violations.map((v) => v.path)).toEqual(['src/a.ts']);
  });

  it('a namespaced finding matches the unscoped rule id (no silent miss)', async () => {
    const json = JSON.stringify([
      { filePath: path.join(root, 'src', 'a.ts'), messages: [{ ruleId: '@typescript-eslint/no-unused-vars', line: 1, message: 'unused' }] },
    ]);
    await fakeTool('eslint', `echo '${json}'; exit 1`);
    const out = await linterAdapter.run(req(lintRule('eslint', 'no-unused-vars')));
    expect(out.ok && out.violations.map((v) => v.line)).toEqual([1]);
  });

  it('sameRule: exact, unscoped and different rules', () => {
    expect(sameRule('no-eval', 'no-eval')).toBe(true);
    expect(sameRule('@typescript-eslint/no-unused-vars', 'no-unused-vars')).toBe(true);
    expect(sameRule('no-unused-vars', '@typescript-eslint/no-unused-vars')).toBe(true);
    expect(sameRule('no-unused-expressions', 'no-unused-vars')).toBe(false);
  });

  it.skipIf(!hasTool('eslint'))('live: the real ESLint reports no-eval (skipped when eslint is not installed)', async () => {
    await writeFile(path.join(root, 'eslint.config.mjs'), "export default [{ files: ['**/*.ts'], rules: { 'no-eval': 'error' } }];\n");
    process.env['PATH'] = savedPath;
    const out = await linterAdapter.run(req(lintRule('eslint', 'no-eval')));
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.violations.map((v) => v.line)).toEqual([2]);
  });
});

describe('recorded fixtures for linters not installed here', () => {
  it('ruff: parses its JSON array and keeps the code', () => {
    const parsed = TOOLS['ruff']!.parse(
      [{ code: 'S307', filename: path.join(root, 'src', 'a.py'), location: { row: 3, column: 1 }, message: 'eval' }],
      root,
    );
    expect(parsed).toEqual([{ file: 'src/a.py', code: 'S307', line: 3, message: 'eval' }]);
  });

  it('rubocop: parses files, offenses and cop names', () => {
    const parsed = TOOLS['rubocop']!.parse(
      { files: [{ path: path.join(root, 'app', 'x.rb'), offenses: [{ cop_name: 'Style/Eval', message: 'no eval', location: { line: 7 } }] }] },
      root,
    );
    expect(parsed).toEqual([{ file: 'app/x.rb', code: 'Style/Eval', line: 7, message: 'no eval' }]);
  });

  it('golangci-lint: parses issues by linter name', () => {
    const parsed = TOOLS['golangci-lint']!.parse(
      { Issues: [{ FromLinter: 'gosec', Text: 'G204', Pos: { Filename: 'cmd/x.go', Line: 9 } }] },
      root,
    );
    expect(parsed).toEqual([{ file: 'cmd/x.go', code: 'gosec', line: 9, message: 'G204' }]);
  });

  it('a linter JSON with an unexpected shape is rejected, not read as clean', () => {
    expect(TOOLS['ruff']!.parse({ not: 'an array' }, root)).toBeNull();
    expect(TOOLS['rubocop']!.parse({ files: 'x' }, root)).toBeNull();
  });
});
