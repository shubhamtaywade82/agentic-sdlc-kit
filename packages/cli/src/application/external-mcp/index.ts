// packages/cli/src/application/external-mcp/index.ts
//
// The kit's client side of MCP (ADR-0029): the registry, the policy, and the one broker
// through which a granted external tool is called. The MCP SDK is confined to this
// application layer; core and contracts never import it.

export {
  callExternalTool,
  type ExternalCallRequest,
  type ExternalCallResult,
} from './tool-broker.js';
export { decideToolCall, requiresApproval, type PolicyVerdict } from './tool-policy.js';
export {
  loadServerConfig,
  parseServerConfig,
  SERVER_CONFIG_PATH,
  type ServerConfigResult,
} from './server-config.js';
export { appendExecution, EXECUTION_LOG_PATH } from './execution-recorder.js';
export { formatServerList } from './listing.js';
export {
  loadEffectiveServerConfig,
  mergeServerConfigs,
  type ServerOrigin,
} from './effective-config.js';
export {
  loadUserRegistry,
  saveUserRegistry,
  userRegistryPath,
  type RegistryLocation,
} from './user-registry.js';
export { CATALOG, catalogIds } from './catalog.js';
export {
  installServer,
  listRegistry,
  removeServer,
  type RegistryReport,
} from './registry-commands.js';
