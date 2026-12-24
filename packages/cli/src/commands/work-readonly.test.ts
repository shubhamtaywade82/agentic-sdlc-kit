import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWorkCommand } from './work.js';

function git(root: string, args: readonly string[]): string {
  return execFileSync(
    'git',
    ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args],
    {
      encoding: 'utf8',
    },
  ).trim();
}

type Run = { exitCode: number; out: string; err: string };

const exists = (p: string) =>
  fs.access(p).then(
    () => true,
    () => false,
  );

async function run(root: string, ...args: string[]): Promise<Run> {
  let out = '';
  let err = '';
  const res = await createWorkCommand().run({
    argv: args,
    cwd: root,
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { exitCode: res.exitCode, out, err };
}

describe('kit work readonly', () => {
  let root: string;

  beforeEach(async () => {
    // The record must land in this repository's own state, not in a directory
    // named by the surrounding environment.
    delete process.env['KIT_STATE_DIR'];
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-work-readonly-'));
    git(root, ['init', '-q']);
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    git(root, ['add', 'app.ts']);
    git(root, ['commit', '-q', '-m', 'base']);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('passes when nothing changed since start', async () => {
    expect((await run(root, 'readonly', 'start')).exitCode).toBe(0);
    const verify = await run(root, 'readonly', 'verify', '--json');
    expect(verify.exitCode).toBe(0);
    const report = JSON.parse(verify.out) as {
      baseline: string;
      changed: unknown[];
      headUnchanged: boolean;
    };
    expect(report).toMatchObject({ baseline: 'recorded', changed: [], headUnchanged: true });
  });

  it('fails and names a file edited after start, including one already modified before it', async () => {
    await fs.appendFile(path.join(root, 'app.ts'), '// local edit\n');
    await run(root, 'readonly', 'start');
    await fs.appendFile(path.join(root, 'app.ts'), '// second edit\n');
    const verify = await run(root, 'readonly', 'verify', '--json');
    expect(verify.exitCode).toBe(1);
    expect((JSON.parse(verify.out) as { changed: unknown }).changed).toEqual([
      { path: 'app.ts', kind: 'changed' },
    ]);
  });

  it('fails when no record from start exists, and writes nothing', async () => {
    const verify = await run(root, 'readonly', 'verify');
    expect(verify.exitCode).toBe(1);
    expect(verify.out).toContain('Record: missing');
    expect(await exists(path.join(root, '.ai-kit', 'state', 'work-readonly-baseline.json'))).toBe(
      false,
    );
  });

  it('prints the usage text and exits 2 for an unknown subcommand or option', async () => {
    const sub = await run(root, 'readonly', 'reset');
    expect(sub.exitCode).toBe(2);
    expect(sub.err).toContain('Usage: kit work');
    expect((await run(root, 'readonly', 'start', '--force')).exitCode).toBe(2);
  });

  it('records nothing and exits 1 when Git cannot list the files', async () => {
    const plain = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-work-readonly-plain-'));
    try {
      const start = await run(plain, 'readonly', 'start');
      expect(start.exitCode).toBe(1);
      expect(
        await exists(path.join(plain, '.ai-kit', 'state', 'work-readonly-baseline.json')),
      ).toBe(false);
    } finally {
      await fs.rm(plain, { recursive: true, force: true });
    }
  });

  describe('citations', () => {
    let outside: string;

    const explain = async (text: string): Promise<string> => {
      // The explanation is written outside the repository: a file added inside
      // it would count as a change to the tree.
      const file = path.join(outside, 'explanation.md');
      await fs.writeFile(file, text);
      return file;
    };

    const verifyWith = async (text: string): Promise<{ exitCode: number; citations: unknown }> => {
      const res = await run(
        root,
        'readonly',
        'verify',
        '--explanation',
        await explain(text),
        '--json',
      );
      return { exitCode: res.exitCode, citations: JSON.parse(res.out).citations };
    };

    beforeEach(async () => {
      outside = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-work-readonly-explanation-'));
      await fs.writeFile(
        path.join(root, 'auth.ts'),
        'export const a = 1;\nexport const b = 2;\nexport const c = 3;\n',
      );
      git(root, ['add', 'auth.ts']);
      git(root, ['commit', '-q', '-m', 'auth']);
      await run(root, 'readonly', 'start');
    });

    afterEach(async () => {
      await fs.rm(outside, { recursive: true, force: true });
    });

    it('passes when every reference points at an existing file and line', async () => {
      const res = await verifyWith('Login is checked in `auth.ts:2`.');
      expect(res.exitCode).toBe(0);
      expect(res.citations).toEqual({ checked: 1, invalid: [] });
    });

    it('fails and reports a missing file and a line beyond the end of a file', async () => {
      const res = await verifyWith('See auth.ts:99 and missing.ts:1.');
      expect(res.exitCode).toBe(1);
      expect(res.citations).toEqual({
        checked: 2,
        invalid: [
          { reference: 'auth.ts:99', reason: 'line-out-of-range' },
          { reference: 'missing.ts:1', reason: 'missing-file' },
        ],
      });
    });

    it('does not count an absolute path or parent-directory traversal as a reference', async () => {
      const res = await verifyWith('See /etc/passwd:1 and ../secret.txt:1 and auth.ts:1.');
      expect(res.exitCode).toBe(0);
      expect(res.citations).toEqual({ checked: 1, invalid: [] });
    });

    it('does not report a URL or a clock time as a reference', async () => {
      const res = await verifyWith(
        'Deployed at 10:30; see https://example.com:443/status and auth.ts:1.',
      );
      expect(res.exitCode).toBe(0);
      expect(res.citations).toEqual({ checked: 1, invalid: [] });
    });

    it('fails when the explanation has no source reference', async () => {
      const res = await run(
        root,
        'readonly',
        'verify',
        '--explanation',
        await explain('No reference here.'),
      );
      expect(res.exitCode).toBe(1);
      expect(res.out).toContain('Citations: no source reference found');
    });

    it('reports that citations were not checked when no explanation is given', async () => {
      const res = await run(root, 'readonly', 'verify');
      expect(res.exitCode).toBe(0);
      expect(res.out).toContain('Citations: not checked');
      expect(res.out).toContain(
        'Read-only verification: INCOMPLETE (no change found; citations not checked)',
      );
      expect(res.out).not.toContain('PASSED');
    });

    it('fails when the explanation file cannot be read', async () => {
      const res = await run(
        root,
        'readonly',
        'verify',
        '--explanation',
        path.join(outside, 'absent.md'),
      );
      expect(res.exitCode).toBe(1);
      expect(res.err).toContain('cannot read explanation');
    });
  });
});
