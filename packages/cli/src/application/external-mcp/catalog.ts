// packages/cli/src/application/external-mcp/catalog.ts
//
// Built-in server definitions that `kit mcp install` can add to the user registry. A catalog
// entry is a starting point, not a grant: every tool is granted explicitly with its capability,
// and the environment allowlist names only what the server needs to find its toolchain.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ExternalMcpServerSchema, type ExternalMcpServer } from '@agentic-sdlc-kit/contracts';

const RFE_READ_TOOLS = [
  'rfe_list_repositories',
  'rfe_health',
  'rfe_get_capabilities',
  'rfe_search_feature',
  'rfe_get_feature_graph',
  'rfe_get_symbol',
  'rfe_get_source',
  'rfe_find_path',
  'rfe_impact_analysis',
  'rfe_explain_edge',
  'rfe_get_changed_impact',
] as const;

// Each variable is forwarded only when the host sets it. None of them carries a credential.
const RUBY_TOOLCHAIN_ENV = [
  'RBENV_ROOT',
  'RBENV_VERSION',
  'GEM_HOME',
  'GEM_PATH',
  'RUBY_ROOT',
  'RUBY_VERSION',
  'MY_RUBY_HOME',
  'MISE_DATA_DIR',
  'ASDF_DIR',
  'RFE_DB_PATH',
  'RFE_MCP_TIMEOUT_MS',
];

export const RFE_SERVER: ExternalMcpServer = ExternalMcpServerSchema.parse({
  id: 'rails-flow-explorer',
  enabled: true,
  command: 'rfe-mcp',
  args: [],
  envAllowlist: RUBY_TOOLCHAIN_ENV,
  protocol: 'legacy',
  timeoutMs: 120_000,
  maxInputBytes: 16_384,
  maxOutputBytes: 1_048_576,
  tools: [
    ...RFE_READ_TOOLS.map((name) => ({ name, capability: 'repository.read' as const })),
    // Index invalidation writes only RFE's cache. It stays gated, and the agent gateway refuses it.
    { name: 'rfe_refresh_graph', capability: 'code_index.refresh' as const },
  ],
});

function loadExtraCatalogEntries(): Record<string, ExternalMcpServer> {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const local = path.join(dir, 'catalog-extras.json');
  const file = existsSync(local)
    ? local
    : path.resolve(dir, '../../../src/application/external-mcp/catalog-extras.json');
  const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown[];
  const out: Record<string, ExternalMcpServer> = {};
  for (const item of raw) {
    const parsed = ExternalMcpServerSchema.parse(item);
    out[parsed.id] = parsed;
  }
  return out;
}

export const CATALOG: Readonly<Record<string, ExternalMcpServer>> = {
  'rails-flow-explorer': RFE_SERVER,
  ...loadExtraCatalogEntries(),
};

export function catalogIds(): string[] {
  return Object.keys(CATALOG).sort();
}
