// packages/cli/src/commands/code-intelligence/project-file.ts
//
// Writing the selection into .ai-kit/project.yml. Setup never overwrites an
// existing codeIntelligence section, and it re-validates the file before the
// atomic write.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { CodeIntelligenceConfig } from '@agentic-sdlc-kit/contracts';
import { parseProfileFromYaml } from '@agentic-sdlc-kit/core';
import { initCommand } from '../init.js';
import type { CommandContext, CommandResult } from '../types.js';
import { PROFILE_PATH, fail, type Contribution } from './shared.js';

async function writeAtomic(file: string, text: string): Promise<void> {
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, text);
  await fs.rename(temp, file);
}

/** The selection setup writes, from the contribution's declared client contract. */
function selectionOf(contribution: Contribution): CodeIntelligenceConfig {
  return {
    provider: contribution.provider,
    serverId: contribution.serverId,
    failOpen: contribution.failOpen,
    requireFreshRevision: contribution.requireFreshRevision,
  };
}

function selectionYaml(contribution: Contribution): string {
  const sel = selectionOf(contribution);
  return `codeIntelligence:
  provider: ${sel.provider}
  serverId: ${sel.serverId}
  failOpen: ${sel.failOpen}
  requireFreshRevision: ${sel.requireFreshRevision}
`;
}

/**
 * A section that already selects this provider is kept as it is, including failOpen and requireFreshRevision. `kit init`
 * writes its own defaults for those, and the user's choice must not be replaced by setup's.
 */
function selectsThisProvider(current: CodeIntelligenceConfig, contribution: Contribution): boolean {
  return (
    current.provider === contribution.provider && current.serverId === contribution.serverId
  );
}

/** An existing section: kept when it selects this provider, refused otherwise. */
function alreadySelected(
  ctx: CommandContext,
  current: CodeIntelligenceConfig,
  contribution: Contribution,
): CommandResult {
  if (selectsThisProvider(current, contribution)) {
    ctx.stdout(
      `code intelligence is already configured for this project (failOpen: ${current.failOpen}, requireFreshRevision: ${current.requireFreshRevision}); setup keeps these settings\n`,
    );
    return { exitCode: 0 };
  }
  return fail(
    ctx,
    `kit codeintel setup: codeIntelligence is already set to ${JSON.stringify(current)}. Setup never overwrites a section; edit .ai-kit/project.yml by hand.`,
  );
}

/** Adds the selection to project.yml. The file is re-validated before the write; a section is never overwritten. */
export async function selectProvider(
  ctx: CommandContext,
  file: string,
  contribution: Contribution,
): Promise<CommandResult> {
  let yaml: string;
  try {
    yaml = await fs.readFile(file, 'utf8');
  } catch {
    return fail(ctx, "kit codeintel setup: no .ai-kit/project.yml. Run 'kit init' first.");
  }
  const profile = parseProfileFromYaml(yaml);
  if (!profile.ok)
    return fail(ctx, `kit codeintel setup: .ai-kit/project.yml is invalid: ${profile.error.message}`);
  const current = profile.value.codeIntelligence;
  if (current !== undefined) return alreadySelected(ctx, current, contribution);
  const next = `${yaml.endsWith('\n') ? yaml : `${yaml}\n`}${selectionYaml(contribution)}`;
  if (!parseProfileFromYaml(next).ok) {
    return fail(ctx, 'kit codeintel setup: the resulting project.yml would be invalid; nothing was written');
  }
  await writeAtomic(file, next);
  ctx.stdout('configured code intelligence in .ai-kit/project.yml\n  next: kit codeintel doctor\n');
  return { exitCode: 0 };
}

/**
 * Creates .ai-kit/project.yml with `kit init` when it is missing. Init itself refuses an existing profile, and setup
 * calls it only when there is none, so no profile is ever overwritten. `--no-init` leaves the choice to the user.
 */
export async function ensureProfile(ctx: CommandContext, root: string): Promise<string | undefined> {
  const exists = await fs.access(path.join(root, PROFILE_PATH)).then(
    () => true,
    () => false,
  );
  if (exists) return undefined;
  if (ctx.argv.includes('--no-init'))
    return "kit codeintel setup: no .ai-kit/project.yml. Run 'kit init' first.";
  const init = await initCommand.run({
    argv: [root],
    cwd: root,
    stdout: ctx.stdout,
    stderr: ctx.stderr,
  });
  return init.exitCode === 0
    ? undefined
    : `kit codeintel setup: 'kit init' did not complete (exit ${init.exitCode})`;
}
