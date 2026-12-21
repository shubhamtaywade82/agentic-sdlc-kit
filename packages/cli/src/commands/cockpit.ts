// packages/cli/src/commands/cockpit.ts
//
// `kit cockpit` — interactive terminal view of the dashboard snapshot. The TUI
// lives in the optional @agentic-mods/cockpit package so the core CLI carries
// no React/Yoga dependency; without a TTY it prints the plain-text dashboard.

import { buildDashboardSnapshot, formatHuman } from './dashboard.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const COCKPIT_PACKAGE = '@agentic-mods/cockpit';

type RunCockpit = (load: () => ReturnType<typeof buildDashboardSnapshot>) => Promise<void>;

async function loadCockpit(): Promise<RunCockpit | null> {
  try {
    // Variable specifier: the package is optional, so tsc must not resolve it.
    const mod = (await import(COCKPIT_PACKAGE)) as { runCockpit: RunCockpit };
    return mod.runCockpit;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_MODULE_NOT_FOUND') return null;
    throw error;
  }
}

export const cockpitCommand: Command = {
  name: 'cockpit',
  summary: 'Interactive terminal view of repository, feature-run and review state.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const load = () => buildDashboardSnapshot(ctx.cwd, new Date());
    if (!process.stdout.isTTY) {
      ctx.stdout(formatHuman(await load()));
      return { exitCode: 0 };
    }
    const runCockpit = await loadCockpit();
    if (runCockpit === null) {
      ctx.stderr(`kit cockpit: ${COCKPIT_PACKAGE} is not installed (pnpm add -D ${COCKPIT_PACKAGE})\n`);
      return { exitCode: 1, message: 'cockpit package missing' };
    }
    await runCockpit(load);
    return { exitCode: 0 };
  },
};
