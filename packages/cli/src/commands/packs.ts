// packages/cli/src/commands/packs.ts
//
// `kit packs install <dir> | remove <id> | list`: the project's digest-pinned pack registry. `install` and `remove`
// change `.ai-kit/packs/` and `.ai-kit/packs.lock.json`; `list` changes nothing. `list` exits non-zero when any
// installed pack is modified or missing, or when any diagnostic is present, so a script cannot read drift as success.

import { promises as fs } from 'node:fs';
import { installPack, listPacks, removePack } from '../application/packs/registry.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = 'Usage: kit packs install <dir> | remove <id> | list\n';

export const packsCommand: Command = {
  name: 'packs',
  summary: 'Install, remove and verify digest-pinned project packs under .ai-kit/packs.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const [sub, ...rest] = ctx.argv;
    const root = await realRoot(ctx.cwd);
    if (sub === 'install' && rest.length === 1) return install(ctx, root, rest[0] ?? '');
    if (sub === 'remove' && rest.length === 1) return remove(ctx, root, rest[0] ?? '');
    if (sub === 'list' && rest.length === 0) return list(ctx, root);
    ctx.stderr(USAGE);
    return { exitCode: 2, message: 'kit packs: expected install <dir>, remove <id> or list' };
  },
};

async function install(ctx: CommandContext, root: string, dir: string): Promise<CommandResult> {
  const out = await installPack(root, dir);
  if (!out.ok) {
    ctx.stderr(`${out.message}\n`);
    return { exitCode: 1, message: 'kit packs install: refused' };
  }
  ctx.stdout(`installed ${out.id} (sha256:${out.digest.slice(0, 12)})\n`);
  return { exitCode: 0 };
}

async function remove(ctx: CommandContext, root: string, id: string): Promise<CommandResult> {
  const out = await removePack(root, id);
  if (!out.ok) {
    ctx.stderr(`${out.message}\n`);
    return { exitCode: 1, message: 'kit packs remove: refused' };
  }
  ctx.stdout(`removed ${out.id}\n`);
  return { exitCode: 0 };
}

async function list(ctx: CommandContext, root: string): Promise<CommandResult> {
  const read = await listPacks(root);
  if (read.entries.length === 0 && read.diagnostics.length === 0) {
    ctx.stdout('no installed packs\n');
    return { exitCode: 0 };
  }
  for (const entry of read.entries) {
    const observed = entry.observedDigest === undefined ? '' : ` observed sha256:${entry.observedDigest.slice(0, 12)}`;
    ctx.stdout(`${entry.id}  ${entry.state}  pinned sha256:${entry.digest.slice(0, 12)}${observed}\n`);
  }
  for (const d of read.diagnostics) ctx.stderr(`${d.source}: ${d.refusal}: ${d.message}\n`);
  const healthy = read.diagnostics.length === 0 && read.entries.every((e) => e.state === 'verified');
  return healthy ? { exitCode: 0 } : { exitCode: 1, message: 'kit packs list: installed packs do not verify' };
}

async function realRoot(cwd: string): Promise<string> {
  return fs.realpath(cwd).catch(() => cwd);
}
