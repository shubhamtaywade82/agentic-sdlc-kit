// packages/cli/src/commands/quick-check.test.ts
//
// PORT-3: the CLI entry is advisory — a failing check still exits 0;
// exit 1 only for usage errors and unreadable/invalid profiles.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { quickCheckCommand } from './quick-check.js';
import type { CommandContext } from './types.js';

const makeCtx = (
  argv: string[],
  cwd: string,
): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return {
    argv,
    cwd,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    out,
    err,
  };
};

async function tempProject(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-quick-check-'));
}

async function writeProfile(root: string, quickChecks: unknown): Promise<void> {
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  // YAML with a single quickChecks rule; the serializer round-trips it.
  await fs.writeFile(
    path.join(root, '.ai-kit', 'project.yml'),
    [
      'schemaVersion: 1',
      'name: x',
      'stack: [node-typescript]',
      'commands:',
      '  test:',
      '    - [node, --check, "{file}"]',
      'verification:',
      '  quickChecks:',
      '    - pattern: "*.test.ts"',
      '      command: [node, --check, "{file}"]',
    ].join('\n'),
    'utf8',
  );
  void quickChecks;
}

describe('quickCheckCommand', () => {
  it('shows help', async () => {
    const ctx = makeCtx(['--help'], '/');
    const r = await quickCheckCommand.run(ctx);
    expect(r.exitCode).toBe(0);
    expect(ctx.out[0]).toContain('USAGE:');
    expect(ctx.out[0]).toContain('kit quick-check <file>');
  });

  it('missing file argument exits 1 with usage hint', async () => {
    const ctx = makeCtx([], '/');
    const r = await quickCheckCommand.run(ctx);
    expect(r.exitCode).toBe(1);
    expect(ctx.err[0]).toContain('missing <file>');
  });

  it('no profile exits 1 (fail closed on config, not on check results)', async () => {
    const tmp = await tempProject();
    try {
      const ctx = makeCtx(['a.test.ts'], tmp);
      const r = await quickCheckCommand.run(ctx);
      expect(r.exitCode).toBe(1);
      expect(ctx.err[0]).toContain('no readable profile');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('runs the matching rule and exits 0 even when the check fails (advisory)', async () => {
    const tmp = await tempProject();
    try {
      await writeProfile(tmp, null);
      await fs.writeFile(path.join(tmp, 'broken.test.ts'), 'const x: = ;\n', 'utf8');
      const ctx = makeCtx(['broken.test.ts'], tmp);
      const r = await quickCheckCommand.run(ctx);
      expect(r.exitCode).toBe(0); // advisory: feedback, never a gate
      expect(ctx.out.join('')).toContain('exit');
      expect(ctx.out.join('')).not.toBe('');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('an unmatched file prints the no-match line and exits 0', async () => {
    const tmp = await tempProject();
    try {
      await writeProfile(tmp, null);
      await fs.writeFile(path.join(tmp, 'notes.md'), 'hello\n', 'utf8');
      const ctx = makeCtx(['notes.md'], tmp);
      const r = await quickCheckCommand.run(ctx);
      expect(r.exitCode).toBe(0);
      expect(ctx.out[0]).toContain('no quick-check rule matches');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});
