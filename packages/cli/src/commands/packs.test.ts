// packages/cli/src/commands/packs.test.ts

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INSTALLED_PACKS_RELATIVE } from '@agentic-sdlc-kit/core';
import { packsCommand } from './packs.js';
import type { CommandContext, CommandResult } from './types.js';

let scratch: string[] = [];
let project: string;

beforeEach(async () => {
  project = await tempDir();
});

afterEach(async () => {
  await Promise.all(scratch.map((d) => fs.rm(d, { recursive: true, force: true })));
  scratch = [];
});

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-packs-cmd-'));
  scratch.push(dir);
  return dir;
}

async function run(argv: string[]): Promise<{ result: CommandResult; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const ctx: CommandContext = {
    argv,
    cwd: project,
    stdout: (s) => out.push(s),
    stderr: (s) => err.push(s),
  };
  const result = await packsCommand.run(ctx);
  return { result, out: out.join(''), err: err.join('') };
}

async function candidate(id: string): Promise<string> {
  const dir = path.join(await tempDir(), id);
  await fs.mkdir(dir, { recursive: true });
  const manifest = JSON.stringify({
    schemaVersion: 1,
    id,
    name: id,
    description: `${id} test pack`,
    version: '1.0.0',
    stacks: [`${id}-stack`],
    kitCompatibility: '>=1.0.0',
  });
  await fs.writeFile(path.join(dir, 'pack.yml'), manifest);
  return dir;
}

describe('kit packs', () => {
  it('refuses an unknown or malformed subcommand with usage and exit 2', async () => {
    const { result, err } = await run([]);
    expect(result.exitCode).toBe(2);
    expect(err).toMatch(/Usage: kit packs/);
  });

  it('refuses install with no directory argument', async () => {
    const { result } = await run(['install']);
    expect(result.exitCode).toBe(2);
  });

  it('reports an empty registry as such and exits 0', async () => {
    const { result, out } = await run(['list']);
    expect(result.exitCode).toBe(0);
    expect(out).toBe('no installed packs\n');
  });

  it('installs a pack, prints its id and a short digest, and exits 0', async () => {
    const src = await candidate('stack-pack');
    const { result, out } = await run(['install', src]);
    expect(result.exitCode).toBe(0);
    expect(out).toMatch(/^installed stack-pack \(sha256:[a-f0-9]{12}\)\n$/);
  });

  it('exits 1 and says why when an install is refused', async () => {
    const src = await candidate('rival');
    await fs.writeFile(
      path.join(src, 'pack.yml'),
      JSON.stringify({
        schemaVersion: 1,
        id: 'rival',
        name: 'rival',
        description: 'claims a shipped stack',
        version: '1.0.0',
        stacks: ['ruby-rails'],
        kitCompatibility: '>=1.0.0',
      }),
    );
    const { result, err } = await run(['install', src]);
    expect(result.exitCode).toBe(1);
    expect(err).toMatch(/would refuse/);
  });

  it('lists a verified pack with exit 0', async () => {
    await run(['install', await candidate('stack-pack')]);
    const { result, out } = await run(['list']);
    expect(result.exitCode).toBe(0);
    expect(out).toMatch(/^stack-pack {2}verified {2}pinned sha256:[a-f0-9]{12}\n$/);
  });

  it('lists a tampered pack as modified and exits 1, so drift cannot read as success', async () => {
    await run(['install', await candidate('stack-pack')]);
    await fs.writeFile(path.join(project, INSTALLED_PACKS_RELATIVE, 'stack-pack', 'pack.yml'), '{}');
    const { result, out, err } = await run(['list']);
    expect(result.exitCode).toBe(1);
    expect(out).toMatch(/stack-pack {2}modified/);
    expect(err).toMatch(/digest-mismatch/);
  });

  it('removes an installed pack with exit 0 and reports an unknown id with exit 1', async () => {
    await run(['install', await candidate('stack-pack')]);
    const removed = await run(['remove', 'stack-pack']);
    expect(removed.result.exitCode).toBe(0);
    expect(removed.out).toBe('removed stack-pack\n');
    const unknown = await run(['remove', 'stack-pack']);
    expect(unknown.result.exitCode).toBe(1);
    expect(unknown.err).toMatch(/not installed/);
  });
});
