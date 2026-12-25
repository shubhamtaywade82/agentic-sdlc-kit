// packages/cli/src/commands/taskview.ts
//
// `kit taskview` command group: `route` (read-only TaskView task routing),
// `link|drain|reconcile|status` (durable Kit-owned bridge/reconciler), and
// `serve` (signed-webhook receiver). Subcommand implementations live under
// `commands/taskview/`.

import type { Command, CommandContext, CommandResult } from './types.js';
import { BRIDGE_USAGE, runBridgeCommand } from './taskview/bridge.js';
import { ROUTE_USAGE, runRouteCommand } from './taskview/route.js';
import { SERVE_USAGE, runServeCommand } from './taskview/serve.js';
import { refuse } from './taskview/shared.js';

const USAGE = [
  'Usage: kit taskview <subcommand> [options]',
  '',
  'Subcommands:',
  '  route <goalId> <taskId> [--json]    Route a TaskView task through Kit work intake (read-only).',
  '  link <goalId> <taskId> <requestId>  Link a task to a recorded WorkOutcome and queue projection.',
  '  drain [--json]                      Run due TaskView projection jobs.',
  '  reconcile [--json]                  Process inbox, repair drift, invalidate deleted links, drain.',
  '  status [--json]                     Summarise links, inbox, outbox, and dead letters.',
  '  serve --port <port> [--host <host>] Run the signed-webhook receiver.',
  '',
  ROUTE_USAGE,
  '',
  BRIDGE_USAGE,
  '',
  SERVE_USAGE,
].join('\n');

async function dispatch(ctx: CommandContext): Promise<CommandResult> {
  const first = ctx.argv.find((arg) => !arg.startsWith('-'));
  switch (first) {
    case 'route':
      return runRouteCommand(ctx, ctx.argv);
    case 'serve':
      return runServeCommand(ctx, ctx.argv);
    case 'link':
    case 'drain':
    case 'reconcile':
    case 'status':
      return runBridgeCommand(ctx, ctx.argv);
    default:
      return refuse(ctx, `unknown taskview subcommand '${first ?? ''}'`, 2);
  }
}

export const taskviewCommand: Command = {
  name: 'taskview',
  summary: 'Route TaskView tasks, run the durable bridge, and reconcile projections.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(`${USAGE}\n`);
      return { exitCode: 0 };
    }
    if (ctx.argv.length === 0) {
      ctx.stderr(`kit taskview: ${USAGE}\n`);
      return { exitCode: 2, message: 'subcommand required' };
    }
    return dispatch(ctx);
  },
};
