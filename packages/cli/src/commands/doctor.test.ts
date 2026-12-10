// packages/cli/src/commands/doctor.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { doctorCommand } from './doctor.js';
import { VERSION } from '../application/version.js';
import type { CommandContext } from './types.js';

const makeCtx = (cwd = '/'): CommandContext & { out: string[] } => {
  const out: string[] = [];
  return {
    argv: [],
    cwd,
    stdout: (s) => void out.push(s),
    stderr: () => {},
    out,
  };
};

describe('doctorCommand', () => {
  it('prints the kit version and node version', async () => {
    const ctx = makeCtx();
    const r = await doctorCommand.run(ctx);
    expect(r.exitCode).toBeLessThanOrEqual(2); // 0 if healthy, 2 if not
    const text = ctx.out[0] ?? '';
    expect(text).toContain(`kit ${VERSION}`);
    expect(text).toContain('node');
    expect(text).toContain('pnpm');
    expect(text).toContain('workspace');
    expect(text).toContain('Status:');
  });
});

describe('doctorCommand --help', () => {
  it('prints usage without naming a package manager', async () => {
    const ctx = { ...makeCtx(), argv: ['--help'] };
    const r = await doctorCommand.run(ctx);
    expect(r.exitCode).toBe(0);
    const text = ctx.out.join('\n');
    expect(text).toContain('kit doctor');
    expect(text).not.toMatch(/pnpm/i);
  });
});

describe('doctorCommand state root row (AK-4)', () => {
  const KEYS = ['XDG_CONFIG_HOME', 'KIT_STATE_DIR'] as const;
  let saved: Record<string, string | undefined>;
  let xdg: string;
  let parent: string;
  beforeEach(async () => {
    saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
    xdg = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-doctor-xdg-'));
    parent = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-doctor-parent-'));
    process.env.XDG_CONFIG_HOME = xdg;
    delete process.env.KIT_STATE_DIR;
  });
  afterEach(async () => {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    await fs.rm(xdg, { recursive: true, force: true });
    await fs.rm(parent, { recursive: true, force: true });
  });

  const writeGlobal = async (text: string): Promise<void> => {
    await fs.mkdir(path.join(xdg, 'agentic-sdlc-kit'), { recursive: true });
    await fs.writeFile(path.join(xdg, 'agentic-sdlc-kit', 'config.yml'), text, 'utf8');
  };

  it('prints the default root and its source when nothing is configured', async () => {
    const ctx = makeCtx('/p/app');
    await doctorCommand.run(ctx);
    const row = ctx.out[0]?.split('\n').find((line) => line.includes('state root')) ?? '';
    expect(row).toContain(path.resolve('/p/app', '.ai-kit'));
    expect(row).toContain('(source: default)');
    expect(row).toContain('[ok]');
  });

  it('prints the global-config source when the global file sets stateDir', async () => {
    await writeGlobal(`stateDir: ${parent}\n`);
    const ctx = makeCtx('/p/app');
    await doctorCommand.run(ctx);
    const row = ctx.out[0]?.split('\n').find((line) => line.includes('state root')) ?? '';
    expect(row).toContain(parent);
    expect(row).toContain('(source: global-config)');
  });

  it('prints the env source, and the override wins over the global file', async () => {
    await writeGlobal(`stateDir: ${parent}\n`);
    process.env.KIT_STATE_DIR = '/env/dir';
    const ctx = makeCtx('/p/app');
    await doctorCommand.run(ctx);
    const row = ctx.out[0]?.split('\n').find((line) => line.includes('state root')) ?? '';
    expect(row).toContain('(source: env)');
  });

  it('fails the doctor, with exit code 2, when the global config is invalid', async () => {
    await writeGlobal('stateDir: relative/dir\n');
    const ctx = makeCtx('/p/app');
    const result = await doctorCommand.run(ctx);
    const text = ctx.out[0] ?? '';
    expect(text).toMatch(/state root .*unresolved: .*must be an absolute path.*\[FAIL\]/);
    expect(text).toContain('Status: issues found');
    expect(result.exitCode).toBe(2);
  });
});
