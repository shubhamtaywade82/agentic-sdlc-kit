// packages/core/src/onboard/onboard.test.ts
//
// Tests for kit onboard --dry-run (ADR-0023 §7). The central guarantee is that
// a dry run writes nothing: the tree is snapshotted before and after.

import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OnboardReportSchema } from '@agentic-sdlc-kit/contracts';
import { runOnboardDryRun } from './dry-run.js';
import {
  candidateId,
  harvestCodeowners,
  harvestEslintJson,
  harvestGolangci,
  harvestInstructionBullets,
  harvestPrettier,
  harvestRubocop,
  harvestTsconfig,
} from './harvest.js';

const run = promisify(execFile);

async function snapshot(root: string): Promise<string> {
  const lines: string[] = [];
  async function walk(rel: string): Promise<void> {
    const entries = await fs.readdir(path.join(root, rel), { withFileTypes: true });
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const r = rel === '' ? e.name : `${rel}/${e.name}`;
      if (e.isDirectory()) {
        lines.push(`dir ${r}`);
        await walk(r);
      } else {
        const st = await fs.lstat(path.join(root, r));
        const digest = st.isFile()
          ? createHash('sha256').update(await fs.readFile(path.join(root, r))).digest('hex')
          : `link:${await fs.readlink(path.join(root, r))}`;
        lines.push(`file ${r} ${st.size} ${st.mtimeMs} ${digest}`);
      }
    }
  }
  await walk('');
  return lines.join('\n');
}

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-onboard-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const write = async (rel: string, text: string): Promise<void> => {
  await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await fs.writeFile(path.join(root, rel), text);
};

async function fixtureProject(): Promise<void> {
  await write('package.json', JSON.stringify({ name: 'client', dependencies: { express: '4' } }));
  await write(
    'AGENTS.md',
    [
      '# Agent rules',
      '- Business logic must live in services.',
      '- Keep comments short.',
      '- Never commit secrets.',
      '```',
      '- This bullet is inside a code fence and must be ignored.',
      '```',
      '1. Always run the test suite before finishing.',
      '',
    ].join('\n'),
  );
  await write('.prettierrc.json', JSON.stringify({ semi: false, printWidth: 100 }));
  await write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, outDir: 'dist' } }));
  await write('docs/adr/ADR-0001-use-postgres.md', '# ADR-0001: Use PostgreSQL\n\nStatus: Accepted\n');
  await write('docs/adr/notes.md', '# not a decision record\n');
}

describe('runOnboardDryRun', () => {
  it('reports declared sources, candidates and decisions with source references', async () => {
    await fixtureProject();
    const res = await runOnboardDryRun(root);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const report = res.value;

    expect(OnboardReportSchema.safeParse(report).success).toBe(true);
    expect(report.stacks).toContain('node-typescript');
    expect(report.sources.map((s) => s.path)).toEqual(['AGENTS.md', '.prettierrc.json', 'tsconfig.json']);

    const statements = report.candidates.map((c) => c.statement);
    expect(statements).toContain('Business logic must live in services.');
    expect(statements).toContain('Never commit secrets.');
    expect(statements).toContain('Always run the test suite before finishing.');
    expect(statements).toContain('Prettier option semi is false');
    expect(statements).toContain('TypeScript compiler option strict is enabled');
    expect(statements.join('\n')).not.toContain('inside a code fence');
    expect(statements).not.toContain('Keep comments short.');
    expect(report.candidates.every((c) => c.status === 'proposed')).toBe(true);

    expect(report.decisions).toEqual([
      { id: 'ADR-0001', title: 'Use PostgreSQL', path: 'docs/adr/ADR-0001-use-postgres.md' },
    ]);
  });

  it('records the line of each instruction candidate', async () => {
    await fixtureProject();
    const res = await runOnboardDryRun(root);
    const candidate = res.ok ? res.value.candidates.find((c) => c.statement === 'Never commit secrets.') : undefined;
    expect(candidate?.source).toEqual({ path: 'AGENTS.md', line: 4 });
  });

  it('reads decision records named without the ADR- prefix (0001-slug.md)', async () => {
    await write('docs/adr/0003-zod-v3-v4-dual-support.md', '# Zod v3 and v4 support\n');
    const res = await runOnboardDryRun(root);
    expect(res.ok && res.value.decisions.map((d) => [d.id, d.title])).toEqual(
      expect.arrayContaining([['ADR-0003', 'Zod v3 and v4 support']]),
    );
  });

  it('warns when no CODEOWNERS file exists', async () => {
    await fixtureProject();
    const res = await runOnboardDryRun(root);
    expect(res.ok && res.value.notes.map((n) => n.message).join('\n')).toContain('no CODEOWNERS file found');
  });

  it('writes nothing: the tree is identical before and after', async () => {
    await fixtureProject();
    const before = await snapshot(root);
    await runOnboardDryRun(root);
    expect(await snapshot(root)).toBe(before);
    await expect(fs.access(path.join(root, '.ai-kit'))).rejects.toThrow();
  });

  it('is deterministic: the same repository gives the same report', async () => {
    await fixtureProject();
    const a = await runOnboardDryRun(root);
    const b = await runOnboardDryRun(root);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('does not follow a symlinked instruction file', async () => {
    const outside = path.join(root, '..', `kit-outside-${process.pid}.md`);
    await fs.writeFile(outside, '- Always do the forbidden thing.\n');
    try {
      await fs.symlink(outside, path.join(root, 'AGENTS.md'));
      const res = await runOnboardDryRun(root);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const agents = res.value.sources.find((s) => s.path === 'AGENTS.md');
      expect(agents?.note).toBe('symlink not followed');
      expect(res.value.candidates).toEqual([]);
    } finally {
      await fs.rm(outside, { force: true });
    }
  });

  it('does not read a file over the size cap', async () => {
    await write('AGENTS.md', `- Always keep it.\n${'x'.repeat(300 * 1024)}`);
    const res = await runOnboardDryRun(root);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.sources[0]?.note).toMatch(/larger than/);
    expect(res.value.candidates).toEqual([]);
  });

  it('reports a directory named like an instruction file without reading it', async () => {
    await fs.mkdir(path.join(root, '.github', 'copilot-instructions.md'), { recursive: true });
    const res = await runOnboardDryRun(root);
    expect(res.ok && res.value.sources[0]?.note).toBe('directory; contents not harvested');
  });

  it('reports the revision when the project is a git repository', async () => {
    await fixtureProject();
    await run('git', ['init', '-q'], { cwd: root });
    await run('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init'], {
      cwd: root,
    });
    const res = await runOnboardDryRun(root);
    expect(res.ok && res.value.revision).toMatch(/^[0-9a-f]{40}$/);
  });

  it('reports a null revision outside git', async () => {
    const res = await runOnboardDryRun(root);
    expect(res.ok && res.value.revision).toBeNull();
  });
});

describe('harvesters', () => {
  it('instruction bullets: imperative only, fences skipped, numbered lists included', () => {
    const out = harvestInstructionBullets('- Use X.\n- You must do Y.\n```\n- must in fence\n```\n2. Never Z.');
    expect(out.candidates.map((c) => [c.statement, c.line])).toEqual([
      ['You must do Y.', 2],
      ['Never Z.', 6],
    ]);
  });

  it('tsconfig: only explicitly true options; invalid JSON is unparsed, not guessed', () => {
    expect(harvestTsconfig('{"compilerOptions":{"strict":true,"skipLibCheck":false,"target":"ES2022"}}').candidates).toEqual([
      { statement: 'TypeScript compiler option strict is enabled' },
    ]);
    const bad = harvestTsconfig('{ // comment\n"compilerOptions": {} }');
    expect(bad.parsed).toBe(false);
    expect(bad.candidates).toEqual([]);
  });

  it('prettier: each option is a candidate with its value', () => {
    expect(harvestPrettier('{"tabWidth":2}').candidates).toEqual([{ statement: 'Prettier option tabWidth is 2' }]);
  });

  it('eslintrc: error and off severities, including array form', () => {
    const out = harvestEslintJson(
      JSON.stringify({ rules: { 'no-eval': 'error', 'no-var': ['error', {}], 'eqeqeq': 'off', 'x': 'warn' } }),
    );
    expect(out.candidates.map((c) => c.statement)).toEqual([
      'ESLint rule no-eval is an error',
      'ESLint rule no-var is an error',
      'ESLint rule eqeqeq is disabled (declared exclusion)',
    ]);
  });

  it('rubocop: only explicitly disabled cops', () => {
    const out = harvestRubocop('Style/Foo:\n  Enabled: false\nStyle/Bar:\n  Enabled: true\nAllCops:\n  TargetRubyVersion: 3.4\n');
    expect(out.candidates.map((c) => c.statement)).toEqual(['RuboCop cop Style/Foo is disabled (declared exclusion)']);
  });

  it('golangci: enabled and disabled linters', () => {
    const out = harvestGolangci('linters:\n  enable: [errcheck]\n  disable: [gocyclo]\n');
    expect(out.candidates.map((c) => c.statement)).toEqual([
      'golangci-lint enables errcheck',
      'golangci-lint disables gocyclo (declared exclusion)',
    ]);
  });

  it('codeowners: counts rule lines and derives no candidates', () => {
    const out = harvestCodeowners('# owners\n* @team\n/docs @docs\n');
    expect(out.candidates).toEqual([]);
    expect(out.note).toBe('2 ownership rule line(s)');
  });

  it('candidate ids are stable and include the source', () => {
    expect(candidateId('lint-config:.rubocop.yml', 'x')).toBe(candidateId('lint-config:.rubocop.yml', 'x'));
    expect(candidateId('lint-config:.rubocop.yml', 'x')).toMatch(/^declared:lint-config:\.rubocop\.yml#[0-9a-f]{12}$/);
  });
});
