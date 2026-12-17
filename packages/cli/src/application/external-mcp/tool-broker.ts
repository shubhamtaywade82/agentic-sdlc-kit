// packages/cli/src/application/external-mcp/tool-broker.ts
//
// The one path by which the kit calls an external MCP tool (ADR-0029). Checks run in this
// order, and a refused call never contacts the server:
//   1. the registry is valid, the server is configured, and the arguments can be serialised;
//   2. under the ledger lock (shared across processes): the policy, with an approval that names
//      this server and tool, covers these exact arguments, has not expired, and has not been spent;
//   3. the arguments are an object within the server's size limit;
//   4. a `started` record is appended, which spends the approval, and only then is the server
//      contacted;
//   5. the tool is confirmed in the server's own list — a listing that is not the protocol's
//      shape ends as `listing_invalid` — its arguments fit its schema, and it is called with a
//      timeout;
//   6. the result is bounded — a malformed result ends as `result_malformed`, never as an
//      empty success — and an outcome record is appended.
// Every attempt writes at least one record. A record that cannot be written refuses the call.

export type { CallOptions, ExternalCallRequest, ExternalCallResult } from './tool-broker/types.js';
export { callExternalTool } from './tool-broker/call.js';
