// packages/cli/src/commands/install.ts
//
// `kit install [--profile minimal|full-sdlc|runtime] [--stack <stack>] [--dry-run] [--json]`.
// M15 CLI installer: writes configuration files, tracks ownership, supports
// dry-run preview and idempotent re-installation.
//
// Steps live in commands/install/: args, profiles, plan, write, plugins, manifest, format.
// This file sequences them. It exports only installCommand, which commands/index re-exports.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { resolveStackPack } from '@agentic-sdlc-kit/core';
import { linkRuntimePlugins } from './plugin-linker.js';
import { parseInstallArgs, type InstallArgs } from './install/args.js';
import { FILES_BY_PROFILE, PROFILES_WITH_PLUGINS } from './install/profiles.js';
import { planOperations, type InstallOperation } from './install/plan.js';
import { writeOperations } from './install/write.js';
import { pluginOwnershipEntries } from './install/plugins.js';
import { writeOwnershipManifest } from './install/manifest.js';
import {
  formatDryRun,
  formatHelp,
  formatResult,
  type DryRunPlan,
  type InstallResult,
} from './install/format.js';
import type { Command, CommandContext, CommandResult } from './types.js';

type Prepared =
  | { readonly ok: true; readonly profile: string; readonly targetRoot: string }
  | { readonly ok: false; readonly result: CommandResult };

export const installCommand: Command = {
  name: 'install',
  summary: 'Install and configure kit environment, instructions, and stack packs (M15).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }
    const args = parseInstallArgs(ctx.argv);
    const prepared = await prepare(ctx, args);
    if (!prepared.ok) return prepared.result;
    return installInto(ctx, args, prepared.profile, prepared.targetRoot);
  },
};

function refuse(message: string): Prepared {
  return { ok: false, result: { exitCode: 1, message } };
}

/**
 * The three refusals, in their original order: `--dir` without a value,
 * a target directory that does not exist, an unknown profile.
 * --dir selects the project to install into; every write, plugin link and
 * the ownership manifest resolve under that root.
 */
async function prepare(ctx: CommandContext, args: InstallArgs): Promise<Prepared> {
  if (args.dirGiven && (!args.dirArg || args.dirArg.startsWith('-'))) {
    ctx.stderr('kit install: --dir requires a directory path\n');
    return refuse('missing --dir value');
  }
  const targetRoot = path.resolve(ctx.cwd, args.dirArg ?? '.');
  const targetStat = await fs.stat(targetRoot).catch(() => null);
  if (!targetStat?.isDirectory()) {
    ctx.stderr(`kit install: target directory does not exist: ${targetRoot}\n`);
    return refuse(`target directory not found: ${targetRoot}`);
  }
  const profile = args.installProfile;
  if (!profile || !FILES_BY_PROFILE[profile]) {
    ctx.stderr(`kit install: unknown profile '${profile ?? '(missing)'}'\n`);
    return refuse(`unknown profile: ${profile ?? '(missing)'}`);
  }
  return { ok: true, profile, targetRoot };
}

async function installInto(
  ctx: CommandContext,
  args: InstallArgs,
  profile: string,
  targetRoot: string,
): Promise<CommandResult> {
  const operations = await planOperations(targetRoot, FILES_BY_PROFILE[profile]!);
  const stackInfo = stackLabel(args.stackName);
  const withPlugins = PROFILES_WITH_PLUGINS.has(profile);

  // In dry-run mode, print the plan and exit without writing.
  if (args.isDryRun) {
    const plan = dryRunPlan(profile, stackInfo, operations, withPlugins);
    ctx.stdout(args.isJson ? JSON.stringify(plan, null, 2) + '\n' : formatDryRun(plan));
    return { exitCode: 0 };
  }

  const result = await applyInstall(targetRoot, operations, { profile, stack: stackInfo, withPlugins });
  // A plugin that is not linked (conflict, incomplete, not found) means the
  // guards the profile promised are not active: that is not a success.
  const problems = result.plugins.filter(
    (pr) => pr.status !== 'linked' && pr.status !== 'already-linked',
  );
  const outcome = { ...result, installed: problems.length === 0 };
  ctx.stdout(args.isJson ? JSON.stringify(outcome, null, 2) + '\n' : formatResult(outcome));
  return { exitCode: problems.length === 0 ? 0 : 1 };
}

/** Write the planned files, link plugins for plugin-enabled profiles, then write the ownership manifest. */
async function applyInstall(
  targetRoot: string,
  operations: readonly InstallOperation[],
  meta: { profile: string; stack: string; withPlugins: boolean },
): Promise<InstallResult> {
  const now = new Date().toISOString();
  const written = await writeOperations(targetRoot, operations, now);
  // Plugin-enabled profiles also link the runtime guard plugins.
  const pluginResults = meta.withPlugins ? await linkRuntimePlugins(targetRoot) : [];
  const pluginEntries = await pluginOwnershipEntries(targetRoot, pluginResults, now);
  await writeOwnershipManifest(targetRoot, [...written.ownershipEntries, ...pluginEntries]);
  return {
    installed: true,
    profile: meta.profile,
    stack: meta.stack,
    writtenFiles: written.writtenFiles,
    skippedFiles: written.skippedFiles,
    plugins: pluginResults,
    ownershipManifest: '.ai-kit/ownership-manifest.json',
  };
}

function dryRunPlan(
  profile: string,
  stack: string,
  operations: readonly InstallOperation[],
  withPlugins: boolean,
): DryRunPlan {
  return {
    profile,
    stack,
    dryRun: true,
    plugins: withPlugins ? ['sdlc-guard', 'secret-guard', 'model-router', 'run-observer'] : [],
    operations: operations.map((op) => ({ path: op.path, kind: op.kind, sha256: op.sha256 })),
  };
}

function stackLabel(stackName: string | undefined): string {
  if (!stackName) return 'none';
  const pack = resolveStackPack(stackName);
  return pack ? pack.name : stackName;
}
