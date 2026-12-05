// packages/cli/src/commands/mcp.ts
//
// `kit mcp` serves the agent tool surface over the Model Context Protocol on stdio, so a host
// can call the kit's typed tools instead of shelling out. Stdout carries the protocol only.
// `kit mcp servers` lists the external MCP servers the project's registry grants (ADR-0029).
// It starts no server.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { AGENT_TOOL_NAMES } from '@agentic-sdlc-kit/contracts';
import { serveAgentTools } from '../application/agent-tools/mcp-server.js';
import { defaultRfeMcpServerConfig } from '../application/code-intelligence/rfe-bridge.js';
import { formatServerList, loadServerConfig } from '../application/external-mcp/index.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const COUNT = AGENT_TOOL_NAMES.length;

const USAGE = [
  'Usage: kit mcp                 serve the kit tools over MCP on stdio',
  '       kit mcp servers         list external MCP servers and their grants (starts none)',
  '       kit mcp init-rfe        write .ai-kit/mcp-servers.json for Rails Flow Explorer (never overwrites)',
  '',
  `Serves the ${COUNT} agent tools (the workflow tools and the read-only context tools). The working`,
  'directory is the project. Stdout carries the protocol only.',
  '',
].join('\n');

async function listServers(ctx: CommandContext): Promise<CommandResult> {
  const loaded = await loadServerConfig(path.resolve(ctx.cwd));
  if (!loaded.ok) {
    ctx.stderr(`kit mcp servers: ${loaded.error}\n`);
    return { exitCode: 1 };
  }
  ctx.stdout(formatServerList(loaded.config));
  return { exitCode: 0 };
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
  summary: `Serve the ${COUNT} agent tools over MCP on stdio, or list external MCP servers (kit mcp servers).`,
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    if (ctx.argv[0] === 'servers') return listServers(ctx);
    if (ctx.argv[0] === 'init-rfe') return initRfe(ctx);
    await serveAgentTools({ projectRoot: path.resolve(ctx.cwd) });
    return { exitCode: 0 };
  },
};
