// packages/cli/src/application/external-mcp/listing.ts
//
// Reads the registry and says what each configured server may do under it. It starts no
// process and contacts no server: it shows the grants and the approval each one needs.

import type { ExternalMcpConfig } from '@agentic-sdlc-kit/contracts';
import { requiresApproval } from './tool-policy.js';

export function formatServerList(
  config: ExternalMcpConfig,
  origins: Readonly<Record<string, string>> = {},
): string {
  if (config.servers.length === 0) return 'No external MCP servers are configured.\n';
  const lines: string[] = [`External MCP servers: ${config.servers.length}`];
  for (const server of config.servers) {
    const state = server.enabled ? 'enabled' : 'disabled';
    lines.push(
      `  ${server.id}  ${state}  protocol=${server.protocol}  timeout=${server.timeoutMs}ms` +
        (origins[server.id] ? `  origin=${origins[server.id]}` : ''),
    );
    for (const grant of server.tools) {
      const gate = requiresApproval(grant.capability) ? 'needs approval per call' : 'allowed';
      lines.push(`    ${grant.name.padEnd(24)} ${grant.capability.padEnd(18)} ${gate}`);
    }
  }
  return `${lines.join('\n')}\n`;
}
