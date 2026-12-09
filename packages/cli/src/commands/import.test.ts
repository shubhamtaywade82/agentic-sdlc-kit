// packages/cli/src/commands/import.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { importCommand } from './import.js';
import type { CommandContext } from './types.js';

const makeCtx = (
  argv: string[],
  cwd: string,
): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
};

const SPEC = `# Feature Specification: Export report

**Feature Branch**: \`007-export-report\`

**Input**: User description: "Export the monthly report as CSV"

### User Story 1 - Download CSV (Priority: P1)

Finance downloads the report.

**Acceptance Scenarios**:

1. **Given** a finished month, **When** finance clicks export, **Then** a CSV downloads

## Requirements

### Functional Requirements

- **FR-001**: System MUST export all rows

## Success Criteria

- **SC-001**: Export finishes in under 10 seconds
`;

async function project(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-import-'));
  await fs.writeFile(path.join(dir, 'spec.md'), SPEC);
  return dir;
}

describe('kit import spec-kit', () => {
  it('writes a SPEC.md under docs/specifications/<id> that kit can load', async () => {
    const dir = await project();
    const ctx = makeCtx(['spec-kit', 'spec.md'], dir);
    expect((await importCommand.run(ctx)).exitCode).toBe(0);
    const written = await fs.readFile(
      path.join(dir, 'docs/specifications/FEATURE-007/SPEC.md'),
      'utf8',
    );
    expect(written).toContain('# FEATURE-007: Export report');
  });

  it('refuses to replace an existing spec without --force', async () => {
    const dir = await project();
    await importCommand.run(makeCtx(['spec-kit', 'spec.md'], dir));
    const again = makeCtx(['spec-kit', 'spec.md'], dir);
    expect((await importCommand.run(again)).exitCode).toBe(1);
    expect(again.err.join('\n')).toContain('--force');
    expect(
      (await importCommand.run(makeCtx(['spec-kit', 'spec.md', '--force'], dir))).exitCode,
    ).toBe(0);
  });

  it('honours --id and --out', async () => {
    const dir = await project();
    const ctx = makeCtx(['spec-kit', 'spec.md', '--id', 'FEATURE-042', '--out', 'specs/x'], dir);
    expect((await importCommand.run(ctx)).exitCode).toBe(0);
    const written = await fs.readFile(path.join(dir, 'specs/x/SPEC.md'), 'utf8');
    expect(written).toContain('# FEATURE-042: Export report');
  });

  it('fails with usage when the source or the format is missing', async () => {
    const dir = await project();
    expect((await importCommand.run(makeCtx(['spec-kit'], dir))).exitCode).toBe(1);
    expect((await importCommand.run(makeCtx(['openspec', 'spec.md'], dir))).exitCode).toBe(1);
  });

  it('reports a missing file', async () => {
    const ctx = makeCtx(['spec-kit', 'nope.md'], await project());
    expect((await importCommand.run(ctx)).exitCode).toBe(2);
    expect(ctx.err.join('\n')).toContain('cannot read nope.md');
  });

  it('rejects a file that is not a Spec Kit spec', async () => {
    const dir = await project();
    await fs.writeFile(path.join(dir, 'other.md'), '# Notes\n');
    expect((await importCommand.run(makeCtx(['spec-kit', 'other.md'], dir))).exitCode).toBe(1);
  });
});
