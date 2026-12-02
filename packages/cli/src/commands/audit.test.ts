// packages/cli/src/commands/audit.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auditCommand } from './audit.js';
import { bar, buildStatus, parseFindings, parseReportName, renderStatus } from './audit-summary.js';
import type { CommandContext } from './types.js';

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

const REPORT = `# Spec review

### [ARCH-001] Core imports the CLI

Severity: High

### [ARCH-002] Missing gate

Severity: Critical

### [ARCH-003] Nit

Severity: Low

### [ARCH-004] Has no severity line
`;

describe('parseReportName', () => {
  it('accepts the two audit report names and rejects anything else', () => {
    expect(parseReportName('spec-review-2026-12-01.md')).toEqual({
      kind: 'spec',
      date: '2026-12-01',
    });
    expect(parseReportName('token-audit-2026-11-30.md')).toEqual({
      kind: 'tokens',
      date: '2026-11-30',
    });
    expect(parseReportName('spec-review-2026-12-01.txt')).toBeNull();
    expect(parseReportName('notes.md')).toBeNull();
  });
});

describe('parseFindings', () => {
  it('counts each finding by its severity line, and an unlabelled finding as unknown', () => {
    expect(parseFindings(REPORT)).toEqual({
      critical: 1,
      high: 1,
      medium: 0,
      low: 1,
      unknown: 1,
      total: 4,
    });
  });

  it('reads nothing from text without finding headings', () => {
    expect(parseFindings('Severity: High\n\nno findings here\n').total).toBe(0);
  });
});

describe('buildStatus', () => {
  it('keeps the newest report of each kind and ignores files that are not audit reports', () => {
    const status = buildStatus([
      { name: 'spec-review-2026-11-01.md', text: REPORT },
      { name: 'spec-review-2026-12-01.md', text: '### [ARCH-001] x\n\nSeverity: Medium\n' },
      { name: 'token-audit-2026-11-15.md', text: '### [TOKEN-001] y\n\nSeverity: High\n' },
      { name: 'README.md', text: '### [ARCH-009] z\n\nSeverity: High\n' },
    ]);
    expect(status.schemaVersion).toBe(1);
    expect(status.reports).toHaveLength(3);
    expect(status.latest.spec?.date).toBe('2026-12-01');
    expect(status.latest.spec?.findings.medium).toBe(1);
    expect(status.latest.tokens?.findings.high).toBe(1);
  });

  it('reports an audit that was never run as null', () => {
    const status = buildStatus([]);
    expect(status.latest).toEqual({ spec: null, tokens: null });
    expect(renderStatus(status)).toContain('Specification audit: not run yet');
  });
});

describe('bar and renderStatus', () => {
  it('scales the bar to the largest count and keeps a non-zero count visible', () => {
    expect(bar(0, 4)).toBe('');
    expect(bar(4, 4)).toHaveLength(20);
    expect(bar(1, 100)).toHaveLength(1);
  });

  it('prints one block per audit with a bar for each severity', () => {
    const text = renderStatus(buildStatus([{ name: 'spec-review-2026-12-01.md', text: REPORT }]));
    expect(text).toContain(
      'Specification audit: 2026-12-01  (spec-review-2026-12-01.md, 4 findings)',
    );
    expect(text).toContain('critical');
    expect(text).toContain('Token audit: not run yet');
  });
});

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-audit-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit audit prompt', () => {
  it('prints the prompt from docs/audits', async () => {
    await fs.mkdir(path.join(root, 'docs', 'audits'), { recursive: true });
    await fs.writeFile(
      path.join(root, 'docs', 'audits', 'token-audit.md'),
      '# Token audit\n\nBody.',
    );
    const c = ctx(['prompt', 'tokens'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toBe('# Token audit\n\nBody.\n');
  });

  it('fails with a pointer to the repository root when the prompt is missing', async () => {
    const c = ctx(['prompt', 'spec'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('docs/audits/spec-review.md not found');
  });

  it('rejects an unknown audit kind', async () => {
    const c = ctx(['prompt', 'security'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain("expected 'spec' or 'tokens'");
  });
});

describe('kit audit status', () => {
  it('reads the reports directory and prints the bars', async () => {
    const dir = path.join(root, '.ai-kit', 'reports', 'audits');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'spec-review-2026-12-01.md'), REPORT);
    const c = ctx(['status'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('Specification audit: 2026-12-01');
  });

  it('--json prints the machine-readable status, and reports no reports when none exist', async () => {
    const c = ctx(['status', '--json'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(0);
    const parsed = JSON.parse(c.out.join(''));
    expect(parsed).toEqual({ schemaVersion: 1, reports: [], latest: { spec: null, tokens: null } });
  });
});

describe('kit audit footprint', () => {
  async function kitRepo(dir: string): Promise<void> {
    await fs.mkdir(path.join(dir, 'docs', 'audits'), { recursive: true });
    await fs.writeFile(path.join(dir, 'docs', 'audits', 'spec-review.md'), '# spec');
  }

  it('computes bytes and characters, and labels tokens as an estimate', async () => {
    await kitRepo(root);
    await fs.writeFile(path.join(root, 'AGENTS.md'), 'é'.repeat(10));
    const c = ctx(['footprint', '--json'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(0);
    const parsed = JSON.parse(c.out.join(''));
    expect(parsed.files).toContainEqual({
      file: 'AGENTS.md',
      bytes: 20,
      chars: 10,
      estimatedTokens: 3,
    });
    expect(parsed.usage).toBe('UNKNOWN');
  });

  it('prints the table with the estimate label and the usage caveat', async () => {
    await kitRepo(root);
    await fs.writeFile(path.join(root, 'AGENTS.md'), 'x'.repeat(8));
    const c = ctx(['footprint'], root);
    await auditCommand.run(c);
    const text = c.out.join('');
    expect(text).toContain('ESTIMATED at chars/4');
    expect(text).toContain('Actual token usage: UNKNOWN');
  });

  it('fails, with no table, when none of the instruction files is found', async () => {
    const c = ctx(['footprint'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(1);
    expect(c.out.join('')).toBe('');
    expect(c.err.join('')).toContain('none of the 5 instruction files were found under');
    const json = ctx(['footprint', '--json'], root);
    expect((await auditCommand.run(json)).exitCode).toBe(1);
    expect(json.out.join('')).toBe('');
  });

  it('refuses instruction files that come without a kit audit prompt, since that is not the kit repository', async () => {
    await fs.writeFile(path.join(root, 'AGENTS.md'), 'x'.repeat(8));
    const c = ctx(['footprint'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(1);
    expect(c.out.join('')).toBe('');
    expect(c.err.join('')).toContain('this is not the kit repository');
  });

  it('names the instruction files it could not find, in the table and in --json', async () => {
    await kitRepo(root);
    await fs.writeFile(path.join(root, 'AGENTS.md'), 'x'.repeat(8));
    const expected = ['GEMINI.md', 'CLAUDE.md', 'docs/audits/token-audit.md'];
    const table = ctx(['footprint'], root);
    expect((await auditCommand.run(table)).exitCode).toBe(0);
    expect(table.out.join('')).toContain(`Not found: ${expected.join(', ')}`);
    const json = ctx(['footprint', '--json'], root);
    await auditCommand.run(json);
    expect(JSON.parse(json.out.join('')).missing).toEqual(expected);
  });
});

describe('kit audit usage', () => {
  it('prints the usage with no subcommand and fails', async () => {
    const c = ctx([], root);
    expect((await auditCommand.run(c)).exitCode).toBe(1);
    expect(c.out.join('')).toContain('kit audit prompt <spec|tokens>');
  });

  it('rejects an unknown subcommand', async () => {
    const c = ctx(['explode'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain("unknown subcommand 'explode'");
  });
});

describe('kit audit help and alignment', () => {
  it('-h exits 0, as --help does', async () => {
    const short = ctx(['-h'], root);
    expect((await auditCommand.run(short)).exitCode).toBe(0);
    const long = ctx(['--help'], root);
    expect((await auditCommand.run(long)).exitCode).toBe(0);
  });

  it('the footprint total token count lines up with the rows', async () => {
    await fs.writeFile(path.join(root, 'AGENTS.md'), 'x'.repeat(4000));
    await fs.mkdir(path.join(root, 'docs', 'audits'), { recursive: true });
    await fs.writeFile(path.join(root, 'docs', 'audits', 'spec-review.md'), '# spec');
    const c = ctx(['footprint'], root);
    await auditCommand.run(c);
    const lines = c.out.join('').split('\n');
    const row = lines.find((l) => l.includes('AGENTS.md'))!;
    const total = lines.find((l) => l.includes('total'))!;
    expect(total.indexOf(' tok')).toEqual(row.indexOf(' tok'));
  });
});

describe('kit audit options are refused, not ignored', () => {
  it('--dir=<path> audits the named directory, not the working directory', async () => {
    const other = path.join(root, 'other');
    const dir = path.join(other, '.ai-kit', 'reports', 'audits');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'spec-review-2026-12-01.md'), REPORT);
    const c = ctx(['status', `--dir=${other}`], root);
    expect((await auditCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('Specification audit: 2026-12-01');
  });

  it('an unknown option exits 1 with no output, instead of rendering the default', async () => {
    const c = ctx(['status', '--jsom'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(1);
    expect(c.out.join('')).toBe('');
    expect(c.err.join('')).toContain("unknown option '--jsom'");
  });

  it('--dir with no path exits 1', async () => {
    const bare = ctx(['status', '--dir'], root);
    expect((await auditCommand.run(bare)).exitCode).toBe(1);
    expect(bare.err.join('')).toContain('--dir needs a path');
    const empty = ctx(['status', '--dir='], root);
    expect((await auditCommand.run(empty)).exitCode).toBe(1);
  });
});

describe('kit audit refuses the arguments a subcommand does not take', () => {
  it('refuses an extra positional argument', async () => {
    const c = ctx(['prompt', 'spec', 'extra'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain("unexpected argument 'extra' for 'prompt'");
  });

  it('refuses --json on a subcommand that does not print JSON', async () => {
    const c = ctx(['prompt', '--json', 'spec'], root);
    expect((await auditCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain("'--json' does not apply to 'prompt'");
  });
});

describe('kit audit help is handled before any refusal', () => {
  it('prints the usage and exits 0 for -h or --help after any subcommand', async () => {
    for (const argv of [
      ['prompt', '-h'],
      ['status', '--help'],
      ['footprint', '-h'],
    ]) {
      const c = ctx(argv, root);
      expect((await auditCommand.run(c)).exitCode).toBe(0);
      expect(c.out.join('')).toContain('Usage: kit audit');
      expect(c.err.join('')).toBe('');
    }
  });
});
