// packages/cli/src/application/agent-tools/dispatch/shared.ts
//
// The result and context of an agent tool call, and the helpers every handler uses.

import type { RegistryLocation } from '../../external-mcp/index.js';

export const SEARCH_LIMIT = 25;

export function matches(query: string | undefined, fields: readonly string[]): boolean {
  if (query === undefined || query.trim() === '') return true;
  const needle = query.toLowerCase();
  return fields.some((f) => f.toLowerCase().includes(needle));
}

export type AgentToolResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: string };

export interface AgentToolContext {
  readonly projectRoot: string;
  /** Where the user registry lives. Undefined means the user's own configuration directory. */
  readonly registry?: RegistryLocation;
}

// The host calling a tool is an agent. The kit records it as such.
export const ACTOR = { kind: 'agent' } as const;

export function fail(error: string): AgentToolResult {
  return { ok: false, error };
}

export function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
