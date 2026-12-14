// packages/cli/src/commands/code-intelligence/health.ts
//
// The doctor's grant check and the provider health judgement. The health
// judgement reads every constant from the pack's declared health contract,
// so a second provider is judged by its own pack's numbers.

import { CATALOG } from '../../application/external-mcp/catalog.js';
import { callExternalTool } from '../../application/external-mcp/index.js';
import type { Check, ContributingPack, HealthContract } from './shared.js';

/**
 * The read-only tools the built-in server definition grants, so a stale registry entry shows up as
 * missing names in the grants check, not later as a refused tool call. A server without a built-in
 * definition cannot be verified this way; the check then reports what the entry grants instead of
 * claiming a verification it cannot make.
 */
export function expectedTools(serverId: string): readonly string[] | undefined {
  const builtin = CATALOG[serverId];
  return builtin
    ? builtin.tools.filter((t) => t.capability === 'repository.read').map((t) => t.name)
    : undefined;
}

export function grantCheck(
  serverId: string,
  granted: readonly string[],
  expected: readonly string[] | undefined,
): Check {
  if (expected === undefined) {
    return {
      name: 'grants',
      ok: true,
      detail: `${granted.length} tools granted (no built-in definition for '${serverId}'; names not verified)`,
    };
  }
  const missing = expected.filter((t) => !granted.includes(t));
  if (missing.length === 0) {
    return { name: 'grants', ok: true, detail: `${expected.length} read-only tools granted` };
  }
  return {
    name: 'grants',
    ok: false,
    detail: `not granted: ${missing.join(', ')}. Repair: kit mcp install ${serverId} --force`,
  };
}

interface HealthEnvelope {
  readonly schemaVersion?: string;
  readonly data?: { readonly provider?: { status?: string; version?: string; error?: string } };
}

/** JSON.parse with the parse failure as `undefined`. A parsed `null` is returned as is, as before. */
function parseEnvelope(text: string): HealthEnvelope | undefined {
  try {
    return JSON.parse(text) as HealthEnvelope;
  } catch {
    return undefined;
  }
}

/**
 * Judges the provider's answer to the health call. The contract version is checked before the
 * payload is read, so a schema the kit was not tested against fails here rather than being
 * misread. Every constant the judgement needs — the version, the reachable status, the display
 * label — comes from the pack's declared health contract, so a second provider is judged by its
 * own pack's numbers, not a hardcoded provider's.
 */
export function healthFromEnvelope(text: string, health: HealthContract): Check {
  const envelope = parseEnvelope(text);
  if (envelope === undefined) {
    return { name: health.tool, ok: false, detail: 'the provider answered something other than its JSON envelope' };
  }
  if (envelope.schemaVersion !== health.schemaVersion) {
    return { name: health.tool, ok: false, detail: `the provider answered contract ${envelope.schemaVersion ?? 'none'}; this kit was tested against ${health.schemaVersion}` };
  }
  const provider = envelope.data?.provider;
  if (provider?.status === health.okStatus) {
    const version = provider.version ?? 'version unknown';
    return { name: health.tool, ok: true, detail: `${health.label} reachable (${version})` };
  }
  return { name: health.tool, ok: false, detail: `${health.label} not reachable: ${provider?.error ?? 'unknown error'}` };
}

/** Calls the provider's health tool through the broker, then judges the answer. */
export async function healthCheck(root: string, chosen: ContributingPack): Promise<Check | undefined> {
  const health = chosen.contribution.health;
  if (health === undefined) return undefined;
  const outcome = await callExternalTool(root, {
    serverId: chosen.contribution.serverId,
    tool: health.tool,
    args: {},
  });
  if (outcome.status !== 'success' || outcome.value === undefined) {
    return {
      name: health.tool,
      ok: false,
      detail: `call ${outcome.status}${outcome.reason ? ` (${outcome.reason})` : ''}`,
    };
  }
  return healthFromEnvelope(outcome.value.content.map((b) => b.text).join('\n'), health);
}
