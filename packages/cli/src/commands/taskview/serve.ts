// packages/cli/src/commands/taskview/serve.ts
//
// `kit taskview serve --port <port> [--host <host>]`: run the signed-webhook
// HTTP receiver for TaskView deliveries. The receiver only verifies, parses,
// deduplicates, and enqueues verified events into the Kit inbox; reconcile or
// drain workers apply projections later.

import {
  startTaskViewWebhookServer,
  type StartedWebhookServer,
} from '../../application/taskview/webhook-server.js';
import type { CommandContext, CommandResult } from '../types.js';
import { refuse } from './shared.js';

export const SERVE_USAGE = [
  'Usage: kit taskview serve --port <port> [--host <host>]',
  '',
  'Runs the TaskView signed-webhook receiver at /taskview/webhook. Reads',
  'TASKVIEW_WEBHOOK_SECRET from the environment, verifies HMAC-SHA256 over the',
  'raw body, deduplicates events in the durable Kit inbox, and returns 2xx',
  'without starting or completing work. Default host: 127.0.0.1.',
].join('\n');

interface ServeArgs {
  readonly port: number;
  readonly host: string;
}

function parseServeArgs(argv: readonly string[]): ServeArgs | string {
  let port: number | null = null;
  let host = '127.0.0.1';
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === 'serve') continue;
    if (arg === '--port') {
      const raw = argv[index + 1];
      if (raw === undefined || !/^\d+$/.test(raw)) return '--port requires a port from 1 to 65535';
      port = Number(raw);
      if (port < 1 || port > 65535) return '--port requires a port from 1 to 65535';
      index += 1;
    } else if (arg === '--host') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('-')) return '--host requires a value';
      host = value;
      index += 1;
    } else {
      return `unknown option ${arg}`;
    }
  }
  if (port === null) return 'serve requires --port <port>';
  return { port, host };
}

function waitForSignal(): Promise<void> {
  return new Promise((resolve) => {
    const stop = (): void => {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
      resolve();
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
}

async function closeServer(server: StartedWebhookServer): Promise<void> {
  await server.close();
}

export async function runServeCommand(
  ctx: CommandContext,
  argv: readonly string[],
): Promise<CommandResult> {
  const parsed = parseServeArgs(argv);
  if (typeof parsed === 'string') return refuse(ctx, parsed, 2);
  const secret = process.env.TASKVIEW_WEBHOOK_SECRET?.trim();
  if (!secret) return refuse(ctx, 'TASKVIEW_WEBHOOK_SECRET must be set', 2);
  let server: StartedWebhookServer;
  try {
    server = await startTaskViewWebhookServer({
      projectRoot: ctx.cwd,
      secret,
      env: process.env,
      now: () => new Date(),
      port: parsed.port,
      host: parsed.host,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return refuse(ctx, `could not start webhook receiver: ${message}`, 1);
  }
  ctx.stdout(`TaskView webhook receiver listening on ${server.url}\n`);
  await waitForSignal();
  await closeServer(server);
  return { exitCode: 0 };
}
