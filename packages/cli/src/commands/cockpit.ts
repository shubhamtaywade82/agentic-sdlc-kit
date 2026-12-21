// packages/cli/src/commands/cockpit.ts
//
// `kit cockpit` — interactive terminal view of the dashboard snapshot. The TUI
// lives in the optional @agentic-mods/cockpit package so the core CLI carries
// no React/Yoga dependency; without a TTY it prints the plain-text dashboard.

import { buildDashboardSnapshot, formatHuman } from './dashboard.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const COCKPIT_PACKAGE = '@agentic-mods/cockpit';

export interface CockpitModule {
  runCockpit(load: () => ReturnType<typeof buildDashboardSnapshot>): Promise<void>;
  askAnswer(options: readonly string[]): Promise<string>;
}

/** The optional cockpit package, or null when it is not installed. */
export async function loadCockpit(): Promise<CockpitModule | null> {
  try {
    // Variable specifier: the package is optional, so tsc must not resolve it.
    return (await import(COCKPIT_PACKAGE)) as CockpitModule;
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
    const cockpit = await loadCockpit();
    if (cockpit === null) {
      ctx.stderr(`kit cockpit: ${COCKPIT_PACKAGE} is not installed (pnpm add -D ${COCKPIT_PACKAGE})\n`);
      return { exitCode: 1, message: 'cockpit package missing' };
    }
    await cockpit.runCockpit(load);
    return { exitCode: 0 };
  },
};
