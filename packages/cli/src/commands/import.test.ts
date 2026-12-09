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
    expect((await importCommand.run(makeCtx(['bogus', 'spec.md'], dir))).exitCode).toBe(1);
  });

  it('reports a missing file', async () => {
    const ctx = makeCtx(['spec-kit', 'nope.md'], await project());
    expect((await importCommand.run(ctx)).exitCode).toBe(2);
    expect(ctx.err.join('\n')).toMatch(/cannot read .*nope.md/);
  });

  it('rejects a file that is not a Spec Kit spec', async () => {
    const dir = await project();
    await fs.writeFile(path.join(dir, 'other.md'), '# Notes\n');
    expect((await importCommand.run(makeCtx(['spec-kit', 'other.md'], dir))).exitCode).toBe(1);
  });

  it('imports an OpenSpec change directory with an explicit id', async () => {
    const dir = await project();
    const change = path.join(dir, 'openspec/changes/dark-mode');
    await fs.mkdir(path.join(change, 'specs/theme'), { recursive: true });
    await fs.writeFile(
      path.join(change, 'proposal.md'),
      '# Proposal: Dark mode\n\n## Intent\nReduce eye strain.\n\n## Scope\nIn scope:\n- Toggle\n\nOut of scope:\n- Custom themes\n',
    );
    await fs.writeFile(
      path.join(change, 'specs/theme/spec.md'),
      '## ADDED Requirements\n\n### Requirement: Toggle\nThe system SHALL offer a toggle.\n\n#### Scenario: Switch\n- GIVEN settings\n- WHEN toggled\n- THEN dark applies\n',
    );
    const ctx = makeCtx(['openspec', 'openspec/changes/dark-mode', '--id', 'FEATURE-005'], dir);
    expect((await importCommand.run(ctx)).exitCode).toBe(0);
    const written = await fs.readFile(
      path.join(dir, 'docs/specifications/FEATURE-005/SPEC.md'),
      'utf8',
    );
    expect(written).toContain('# FEATURE-005: Dark mode');
    expect(written).toContain('REQ-001: Toggle');
  });

  it('requires --id for OpenSpec and reports an unreadable change directory', async () => {
    const dir = await project();
    const noId = makeCtx(['openspec', 'missing'], dir);
    expect((await importCommand.run(noId)).exitCode).toBe(1);
    expect(noId.err.join('\n')).toContain('--id FEATURE-NNN is required');
    const missing = makeCtx(['openspec', 'missing', '--id', 'FEATURE-001'], dir);
    expect((await importCommand.run(missing)).exitCode).toBe(2);
    expect(missing.err.join('\n')).toContain('cannot read');
  });
});

describe('kit import tasks', () => {
  const TASKS =
    '- [ ] T001 Add export in src/export.ts\n- [ ] T002 [P] Add docs in docs/export.md\n- [x] T003 Done\n';

  async function withTasks(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-import-tasks-'));
    await fs.writeFile(path.join(dir, 'tasks.md'), TASKS);
    return dir;
  }

  it('writes docs/plans/<id>/plan.json that kit validate-plan accepts', async () => {
    const dir = await withTasks();
    const ctx = makeCtx(['tasks', 'tasks.md', '--id', 'FEATURE-007', '--verify', 'pnpm test'], dir);
    expect((await importCommand.run(ctx)).exitCode).toBe(0);
    const plan = JSON.parse(
      await fs.readFile(path.join(dir, 'docs/plans/FEATURE-007/plan.json'), 'utf8'),
    );
    expect(plan.tasks).toHaveLength(2);
    expect(plan.tasks[0].verification.command).toEqual(['pnpm', 'test']);
    expect(ctx.out.join('\n')).toContain('1 already-checked task skipped');
  });

  it('needs both --id and --verify', async () => {
    const dir = await withTasks();
    expect(
      (await importCommand.run(makeCtx(['tasks', 'tasks.md', '--verify', 'pnpm test'], dir)))
        .exitCode,
    ).toBe(1);
    expect(
      (await importCommand.run(makeCtx(['tasks', 'tasks.md', '--id', 'FEATURE-007'], dir)))
        .exitCode,
    ).toBe(1);
  });

  it('refuses to overwrite a plan without --force', async () => {
    const dir = await withTasks();
    const argv = ['tasks', 'tasks.md', '--id', 'FEATURE-007', '--verify', 'pnpm test'];
    await importCommand.run(makeCtx(argv, dir));
    expect((await importCommand.run(makeCtx(argv, dir))).exitCode).toBe(1);
    expect((await importCommand.run(makeCtx([...argv, '--force'], dir))).exitCode).toBe(0);
  });
});
