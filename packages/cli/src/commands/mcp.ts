// packages/cli/src/commands/mcp.ts
//
// `kit mcp` serves the agent tool surface over the Model Context Protocol on stdio, so a host can
// call the kit's typed tools. Its subcommands manage the user-level registry of external MCP
// servers, which is installed once per user and shared by every project. Stdout carries the
// protocol only when serving; the subcommands print their own report.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { AGENT_TOOL_NAMES } from '@agentic-sdlc-kit/contracts';
import { serveAgentTools } from '../application/agent-tools/mcp-server.js';
import {
  formatServerList,
  installServer,
  listRegistry,
  loadEffectiveServerConfig,
  removeServer,
  type RegistryReport,
} from '../application/external-mcp/index.js';
import { defaultRfeMcpServerConfig } from '../application/code-intelligence/rfe-bridge.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const COUNT = AGENT_TOOL_NAMES.length;

const USAGE = [
  `Usage: kit mcp                       serve the ${COUNT} agent tools over MCP on stdio`,
  '       kit mcp install <server>      add a built-in server to the user registry (--force to replace)',
  '       kit mcp remove <server>       remove a server from the user registry',
  '       kit mcp registry              list the user registry (starts nothing)',
  '       kit mcp servers               list the servers this project may use, with their origin',
  '       kit mcp init-rfe        write .ai-kit/mcp-servers.json for Rails Flow Explorer (never overwrites)',
  '',
  'Stdout carries the protocol only when serving. The user registry lives under $XDG_CONFIG_HOME',
  'or ~/.config/agentic-sdlc-kit/mcp/servers.json and holds no secret values.',
  '',
].join('\n');

function report(ctx: CommandContext, r: RegistryReport): CommandResult {
  if (r.stdout) ctx.stdout(r.stdout);
  if (r.stderr) ctx.stderr(r.stderr);
  return { exitCode: r.exitCode };
}

async function listServers(ctx: CommandContext): Promise<CommandResult> {
  const loaded = await loadEffectiveServerConfig(path.resolve(ctx.cwd));
  if (!loaded.ok) {
    ctx.stderr(`kit mcp servers: ${loaded.error}\n`);
    return { exitCode: 1 };
  }
  ctx.stdout(formatServerList(loaded.config, loaded.origins));
  return { exitCode: 0 };
}

async function runSubcommand(
  ctx: CommandContext,
  sub: string,
  arg: string | undefined,
): Promise<CommandResult> {
  if (sub === 'servers') return listServers(ctx);
  if (sub === 'registry') return report(ctx, await listRegistry());
  if (sub === 'install') {
    if (!arg)
      return report(ctx, { exitCode: 1, stdout: '', stderr: 'kit mcp install: name a server\n' });
    return report(ctx, await installServer(arg, ctx.argv.includes('--force')));
  }
  if (sub === 'remove') {
    if (!arg)
      return report(ctx, { exitCode: 1, stdout: '', stderr: 'kit mcp remove: name a server\n' });
    return report(ctx, await removeServer(arg));
  }
  if (sub === 'init-rfe') return initRfe(ctx);
  ctx.stderr(`kit mcp: unknown subcommand '${sub}'\n${USAGE}`);
  return { exitCode: 2 };
}

async function initRfe(ctx: CommandContext): Promise<CommandResult> {
  const file = path.join(path.resolve(ctx.cwd), '.ai-kit', 'mcp-servers.json');
  const registry = { schemaVersion: 1, servers: [defaultRfeMcpServerConfig()] };
  await fs.mkdir(path.dirname(file), { recursive: true });
  try {
    // 'wx' fails if the file exists, so a hand-edited registry is never replaced.
    await fs.writeFile(file, `${JSON.stringify(registry, null, 2)}\n`, { flag: 'wx' });
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'EEXIST') throw cause;
    ctx.stderr(`kit mcp init-rfe: ${file} already exists; add the server by hand instead.\n`);
    return { exitCode: 1 };
  }
  ctx.stdout(`Wrote ${file}. Register the repository in RFE, then run kit feature <ID> verify.\n`);
  return { exitCode: 0 };
}

export const mcpCommand: Command = {
  name: 'mcp',
  summary: `Serve the ${COUNT} agent tools over MCP on stdio, or manage external MCP servers (kit mcp --help).`,
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    const [sub, arg] = ctx.argv.filter((a) => !a.startsWith('--'));
    if (sub !== undefined) return runSubcommand(ctx, sub, arg);
    await serveAgentTools({ projectRoot: path.resolve(ctx.cwd) });
    return { exitCode: 0 };
  },
};
