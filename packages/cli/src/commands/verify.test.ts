// packages/cli/src/commands/verify.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { serializeProfileYaml } from '@agentic-sdlc-kit/core';
import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { verifyCommand } from './verify.js';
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

describe('verifyCommand', () => {
  it('shows help when --help is passed', async () => {
    const ctx = makeCtx(['--help'], '/');
    const r = await verifyCommand.run(ctx);
    expect(r.exitCode).toBe(0);
    expect(ctx.out[0]).toContain('Usage: kit verify');
  });

  it('fails if .ai-kit/project.yml does not exist', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-empty-'));
    try {
      const ctx = makeCtx([], tmp);
      const r = await verifyCommand.run(ctx);
      expect(r.exitCode).toBe(1);
      expect(ctx.err[0]).toContain('Profile not found');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('names a subcommand or run id given as the path instead of asking for kit init', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-run-id-'));
    try {
      const ctx = makeCtx(['run', 'run-1798366589345'], tmp);
      const r = await verifyCommand.run(ctx);
      expect(r.exitCode).toBe(1);
      expect(ctx.err[0]).toContain("'run' is not a directory");
      expect(ctx.err[0]).toContain('cd <project> && kit verify');
      expect(ctx.err[0]).not.toContain('kit init');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('still asks for kit init when the given project directory has no profile', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-no-profile-'));
    try {
      await fs.mkdir(path.join(tmp, 'app'));
      const ctx = makeCtx(['app'], tmp);
      const r = await verifyCommand.run(ctx);
      expect(r.exitCode).toBe(1);
      expect(ctx.err[0]).toContain('Profile not found');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('executes configured verification commands and passes', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-pass-'));
    try {
      const aiKitDir = path.join(tmp, '.ai-kit');
      await fs.mkdir(aiKitDir, { recursive: true });

      const profile: ProjectProfile = {
        schemaVersion: 1,
        name: 'test-cli-app',
        stack: ['node-typescript'],
        commands: {
          test: [['node', '-e', 'process.exit(0)']],
        },
      };
      await fs.writeFile(path.join(aiKitDir, 'project.yml'), serializeProfileYaml(profile), 'utf8');

      const ctx = makeCtx([], tmp);
      const r = await verifyCommand.run(ctx);
      expect(r.exitCode).toBe(0);
      expect(ctx.out[0]).toContain('Status:           PASSED');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('records the last verification report under the state directory', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-record-'));
    try {
      await fs.mkdir(path.join(tmp, '.ai-kit'), { recursive: true });
      const profile: ProjectProfile = {
        schemaVersion: 1,
        name: 'test-cli-app',
        stack: ['node-typescript'],
        commands: { test: [['node', '-e', 'process.exit(0)']] },
      };
      await fs.writeFile(path.join(tmp, '.ai-kit', 'project.yml'), serializeProfileYaml(profile), 'utf8');
      await verifyCommand.run(makeCtx([], tmp));
      const recorded = JSON.parse(
        await fs.readFile(path.join(tmp, '.ai-kit', 'state', 'last-verify.json'), 'utf8'),
      );
      expect(recorded.status).toBe('passed');
      const events = await fs.readFile(
        path.join(tmp, '.ai-kit', 'state', 'learning', 'events.jsonl'),
        'utf8',
      );
      const learned = JSON.parse(events.trim().split('\n').at(-1) ?? '{}');
      expect(learned.taskType).toBe('verify');
      expect(learned.outcome).toBe('passed');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('fails verification when a blocking constitution rule is violated (ADR-0023)', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-rules-'));
    try {
      const aiKitDir = path.join(tmp, '.ai-kit');
      await fs.mkdir(path.join(aiKitDir, 'constitution', 'rules'), { recursive: true });
      const profile: ProjectProfile = {
        schemaVersion: 1,
        name: 'test-cli-app',
        stack: ['node-typescript'],
        commands: { test: [['node', '-e', 'process.exit(0)']] },
      };
      await fs.writeFile(path.join(aiKitDir, 'project.yml'), serializeProfileYaml(profile), 'utf8');
      await fs.writeFile(
        path.join(aiKitDir, 'constitution', 'rules', 'ARCH-CORE-001.yml'),
        [
          'schemaVersion: 1',
          'id: ARCH-CORE-001',
          'title: t',
          'statement: s',
          'rationale: r',
          'scope:',
          '  paths:',
          '    - "packages/core/src/**/*.ts"',
          'status: active',
          'mode: blocking',
          'check:',
          '  kind: import-boundary',
          '  from: "@agentic-sdlc-kit/"',
          '  allow:',
          '    - "@agentic-sdlc-kit/contracts"',
          'source: declared',
          'confidence: 1',
          'owner: architecture',
          '',
        ].join('\n'),
      );
      await fs.mkdir(path.join(tmp, 'packages', 'core', 'src'), { recursive: true });
      const source = await fs.readFile(
        new URL('../../../core/src/constitution/fixtures/core-imports-cli.txt', import.meta.url),
        'utf8',
      );
      await fs.writeFile(path.join(tmp, 'packages', 'core', 'src', 'a.ts'), source, 'utf8');

      const ctx = makeCtx([], tmp);
      const r = await verifyCommand.run(ctx);
      expect(r.exitCode).toBe(1);
      const text = ctx.out.join('');
      expect(text).toContain('Status:           FAILED');
      expect(text).toContain('constitution');
      expect(text).toContain('packages/core/src/a.ts:1');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('surfaces schema issues when the profile fails validation (no bare error)', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-schema-'));
    try {
      const aiKitDir = path.join(tmp, '.ai-kit');
      await fs.mkdir(aiKitDir, { recursive: true });
      // stack: [] violates the contract (min 1 entry) — the CLI must say
      // WHY, not just "failed schema validation".
      await fs.writeFile(
        path.join(aiKitDir, 'project.yml'),
        ['schemaVersion: 1', 'name: "x"', 'stack: []', ''].join('\n'),
        'utf8',
      );
      const ctx = makeCtx([], tmp);
      const r = await verifyCommand.run(ctx);
      expect(r.exitCode).toBe(1);
      expect(ctx.err[0]).toContain('failed schema validation');
      expect(ctx.err[0]).toContain('stack');
      expect(ctx.err[0]).toContain('at least one entry');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('hints at the expected commands shape when zero checks are configured', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-zero-'));
    try {
      const aiKitDir = path.join(tmp, '.ai-kit');
      await fs.mkdir(aiKitDir, { recursive: true });
      const profile: ProjectProfile = {
        schemaVersion: 1,
        name: 'zero-checks-app',
        stack: ['node-typescript'],
        commands: {},
      };
      await fs.writeFile(path.join(aiKitDir, 'project.yml'), serializeProfileYaml(profile), 'utf8');

      const ctx = makeCtx([], tmp);
      const r = await verifyCommand.run(ctx);
      expect(r.exitCode).toBe(1);
      expect(ctx.out[0]).toContain('(none configured)');
      expect(ctx.out[0]).toContain('commands:');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});

describe('verifyCommand --strength (ADR-0022)', () => {
  it('fails closed with an honest error for a stack without a mutation adapter', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-strength-'));
    try {
      const aiKitDir = path.join(tmp, '.ai-kit');
      await fs.mkdir(aiKitDir, { recursive: true });
      const profile: ProjectProfile = {
        schemaVersion: 1,
        name: 'strength-cli-app',
        stack: ['cobol'], // no adapter — must fail honestly, never silently skip
        commands: { test: [['node', '-e', 'process.exit(0)']] },
      };
      await fs.writeFile(path.join(aiKitDir, 'project.yml'), serializeProfileYaml(profile), 'utf8');

      const ctx = makeCtx(['--strength'], tmp);
      const r = await verifyCommand.run(ctx);
      expect(r.exitCode).toBe(1);
      expect(ctx.err[0]).toContain('not supported');
      expect(ctx.err[0]).toContain('cobol');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('mentions --strength in help output', async () => {
    const ctx = makeCtx(['--help'], '/');
    await verifyCommand.run(ctx);
    expect(ctx.out[0]).toContain('--strength');
    expect(ctx.out[0]).toContain('ADR-0022');
  });
});
