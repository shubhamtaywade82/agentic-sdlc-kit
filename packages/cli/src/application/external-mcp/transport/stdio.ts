// packages/cli/src/application/external-mcp/transport/stdio.ts
//
// The stdio transport for one configured server. The child receives the SDK's safe default
// environment plus only the variables the project allowlisted, so a credential in the kit's
// own environment reaches a server only by name. Its stderr is discarded: a server may echo
// a credential there, and the kit never prints it.

import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/client/stdio';
import type { ExternalMcpServer } from '@agentic-sdlc-kit/contracts';

export function serverEnvironment(
  server: ExternalMcpServer,
  source: NodeJS.ProcessEnv,
): Record<string, string> {
  const env: Record<string, string> = { ...getDefaultEnvironment() };
  for (const name of server.envAllowlist) {
    const value = source[name];
    if (value !== undefined) env[name] = value;
  }
  return env;
}

export function stdioTransportFor(
  server: ExternalMcpServer,
  projectRoot: string,
  source: NodeJS.ProcessEnv = process.env,
): StdioClientTransport {
  return new StdioClientTransport({
    command: server.command,
    args: [...server.args],
    cwd: projectRoot,
    env: serverEnvironment(server, source),
    stderr: 'ignore',
  });
}
