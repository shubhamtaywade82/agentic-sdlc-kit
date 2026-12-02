// packages/cli/src/application/external-mcp/listing.ts
//
// Reads the registry and says what each configured server may do under it. It starts no
// process and contacts no server: it shows the grants and the approval each one needs.

import type { ExternalMcpConfig } from '@agentic-sdlc-kit/contracts';
import { APPROVAL_REQUIRED } from './tool-policy.js';

export function formatServerList(config: ExternalMcpConfig): string {
  if (config.servers.length === 0) return 'No external MCP servers are configured.\n';
  const lines: string[] = [`External MCP servers: ${config.servers.length}`];
  for (const server of config.servers) {
    const state = server.enabled ? 'enabled' : 'disabled';
    lines.push(
      `  ${server.id}  ${state}  protocol=${server.protocol}  timeout=${server.timeoutMs}ms`,
    );
    for (const grant of server.tools) {
      const gate = APPROVAL_REQUIRED.includes(grant.capability)
        ? 'needs approval per call'
        : 'allowed';
      lines.push(`    ${grant.name.padEnd(24)} ${grant.capability.padEnd(18)} ${gate}`);
    }
  }
  return `${lines.join('\n')}\n`;
}
