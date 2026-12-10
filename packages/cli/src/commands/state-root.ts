// packages/cli/src/commands/state-root.ts
//
// `kit state-root [--json]`. Prints where this project's machinery state lives and which setting chose that
// place. Hosts and the Mods pane call this instead of re-deriving the location. Every field comes from the
// same resolver the writers use, so a caller cannot disagree with them.

import path from 'node:path';
import { projectKey, resolveStateRoot, type StateRootSource } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';

export interface StateRootReport {
  readonly projectRoot: string;
  readonly stateRoot: string;
  readonly projectId: string;
  readonly source: StateRootSource;
}

export function stateRootReport(
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): StateRootReport {
  const projectRoot = path.resolve(cwd);
  const { root, source } = resolveStateRoot(projectRoot, env);
  return { projectRoot, stateRoot: root, projectId: projectKey(projectRoot), source };
}

export const stateRootCommand: Command = {
  name: 'state-root',
  summary: 'Print where this project keeps machinery state, and which setting chose that place.',
  run(ctx: CommandContext): CommandResult {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(
        [
          'kit state-root — Print where this project keeps machinery state.',
          '',
          'USAGE:',
          '  kit state-root [--json]',
          '',
          'Prints the state directory (KIT_STATE_DIR, workspace, or per-user',
          'default) and which setting chose it. --json emits the report object.',
        ].join('\n'),
      );
      return { exitCode: 0 };
    }
    let report: StateRootReport;
    try {
      report = stateRootReport(ctx.cwd);
    } catch (cause) {
      // An invalid global config or a relative KIT_STATE_DIR: the writers fail closed, so this does too.
      ctx.stderr(`kit state-root: ${cause instanceof Error ? cause.message : String(cause)}\n`);
      return { exitCode: 1 };
    }
    ctx.stdout(
      ctx.argv.includes('--json') ? `${JSON.stringify(report, null, 2)}\n` : renderText(report),
    );
    return { exitCode: 0 };
  },
};

function renderText(report: StateRootReport): string {
  return [
    `projectRoot  ${report.projectRoot}`,
    `stateRoot    ${report.stateRoot}`,
    `projectId    ${report.projectId}`,
    `source       ${report.source}`,
  ]
    .join('\n')
    .concat('\n');
}
