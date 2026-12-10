// packages/core/src/verification/quick-check.test.ts
//
// PORT-3: per-edit quick checks — matcher semantics, {file} substitution,
// output cap, and the advisory-by-design contract.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ProjectProfile, QuickCheckRule } from '@agentic-sdlc-kit/contracts';
import {
  QUICK_CHECK_OUTPUT_CAP,
  formatQuickCheck,
  matchQuickCheckRule,
  runQuickCheck,
} from './quick-check.js';

function rule(pattern: string, command: string[]): QuickCheckRule {
  return { pattern, command };
}

function profile(quickChecks?: QuickCheckRule[]): ProjectProfile {
  // Only the fields runQuickCheck reads matter; the rest is inert here.
  return {
    schemaVersion: 1,
    kind: 'library',
    stack: [],
    commands: {},
    ...(quickChecks ? { verification: { quickChecks } } : {}),
  } as unknown as ProjectProfile;
}

describe('matchQuickCheckRule (PORT-3)', () => {
  const rules = [rule('src/**/*.ts', ['true']), rule('docs/*.md', ['true'])];

  it('matches nested paths against ** globs and first match wins', () => {
    expect(matchQuickCheckRule(rules, 'src/a/b/c.test.ts')?.pattern).toBe('src/**/*.ts');
    expect(matchQuickCheckRule(rules, 'docs/guide.md')?.pattern).toBe('docs/*.md');
  });

  it('normalizes leading ./ and backslashes before matching', () => {
    expect(matchQuickCheckRule(rules, './src/x.ts')?.pattern).toBe('src/**/*.ts');
    expect(matchQuickCheckRule(rules, 'src\\x.ts')?.pattern).toBe('src/**/*.ts');
  });

  it('returns null for non-matching paths and for absent/empty rule sets', () => {
    expect(matchQuickCheckRule(rules, 'packages/x/src/y.ts')).toBeNull();
    expect(matchQuickCheckRule(undefined, 'src/x.ts')).toBeNull();
    expect(matchQuickCheckRule([], 'src/x.ts')).toBeNull();
  });
});

describe('runQuickCheck (PORT-3)', () => {
  async function tempProject(): Promise<string> {
    return fs.mkdtemp(path.join(os.tmpdir(), 'kit-quick-check-'));
  }

  it('runs the matched command with {file} substituted as an argv token', async () => {
    const root = await tempProject();
    try {
      // Plain JavaScript so the syntax check passes on every supported
      // Node (type-stripping for .ts under --check is version-dependent).
      await fs.writeFile(path.join(root, 'a.test.ts'), 'const x = 1;\n');
      const res = await runQuickCheck(
        profile([rule('*.test.ts', ['node', '--check', '{file}'])]),
        root,
        'a.test.ts',
      );
      expect(res.matched).toBe(true);
      expect(res.ran).toBe(true);
      expect(res.exitCode).toBe(0);
      expect(res.command).toEqual(['node', '--check', 'a.test.ts']);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('a failing check is data, never an error: exitCode carries the verdict', async () => {
    const root = await tempProject();
    try {
      // A syntax error the language check will report.
      await fs.writeFile(path.join(root, 'broken.test.ts'), 'const x: = ;\n');
      const res = await runQuickCheck(
        profile([rule('*.test.ts', ['node', '--check', '{file}'])]),
        root,
        'broken.test.ts',
      );
      expect(res.ran).toBe(true);
      expect(res.exitCode).not.toBe(0);
      expect(res.output.length).toBeGreaterThan(0);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('unmatched files run nothing (matched:false), no rule configured likewise', async () => {
    const root = await tempProject();
    try {
      const unmatched = await runQuickCheck(profile([rule('src/**/*.ts', ['true'])]), root, 'a.ts');
      expect(unmatched.matched).toBe(false);
      expect(unmatched.ran).toBe(false);
      expect(unmatched.command).toBeNull();

      const none = await runQuickCheck(profile(), root, 'a.ts');
      expect(none.matched).toBe(false);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('a missing binary is reported as ran:false with the reason, never thrown', async () => {
    const root = await tempProject();
    try {
      const res = await runQuickCheck(
        profile([rule('**', ['definitely-not-a-real-binary-xyz', '{file}'])]),
        root,
        'a.ts',
      );
      expect(res.matched).toBe(true);
      expect(res.ran).toBe(false);
      expect(res.exitCode).toBeNull();
      expect(res.output.length).toBeGreaterThan(0);
      expect(res.output.length).toBeLessThanOrEqual(QUICK_CHECK_OUTPUT_CAP + 1); // + ellipsis
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('output is capped at the feedback budget', async () => {
    const root = await tempProject();
    try {
      const big = path.join(root, 'big.txt');
      await fs.writeFile(big, 'x'.repeat(5000) + '\n');
      const res = await runQuickCheck(profile([rule('*.txt', ['cat', '{file}'])]), root, 'big.txt');
      expect(res.matched).toBe(true);
      expect(res.output.length).toBeLessThanOrEqual(QUICK_CHECK_OUTPUT_CAP + 1);
      expect(res.output.endsWith('…')).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('formatQuickCheck', () => {
  it('renders the no-match line, the verdict line, and appends capped output', () => {
    expect(formatQuickCheck('a.ts', {
      matched: false,
      ran: false,
      exitCode: null,
      output: '',
      command: null,
    })).toContain('no quick-check rule matches a.ts');

    expect(formatQuickCheck('a.ts', {
      matched: true,
      ran: true,
      exitCode: 2,
      output: 'E: bad',
      command: ['node', '--check', 'a.ts'],
    })).toContain('exit 2');
    expect(formatQuickCheck('a.ts', {
      matched: true,
      ran: true,
      exitCode: 2,
      output: 'E: bad',
      command: ['node', '--check', 'a.ts'],
    })).toContain('E: bad');
  });
});
