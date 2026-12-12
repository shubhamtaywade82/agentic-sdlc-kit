// packages/cli/src/application/ecosystem/snapshot.ts
//
// The one place the live ecosystem snapshot is assembled. `kit ecosystem status` and the `kit_ecosystem_status`
// agent tool both call it, so a host and a person read the same answer. It reads files and PATH only and starts no
// process (DEP-07).

import { promises as fs } from 'node:fs';
import type { EcosystemStatus } from '@agentic-sdlc-kit/contracts';
import { loadUserRegistry } from '../external-mcp/user-registry.js';
import { VERSION } from '../version.js';
import { buildEcosystemStatus, pathProbe, type EcosystemProbes } from './status.js';

const registryProbe: EcosystemProbes['registry'] = async () => {
  const loaded = await loadUserRegistry();
  return loaded.ok
    ? { ok: true, servers: loaded.config.servers.map((s) => ({ id: s.id, enabled: s.enabled, command: s.command })) }
    : { ok: false, error: loaded.error };
};

/** The live snapshot for the repository at `root`, with the root resolved so a symlinked checkout reads the same. */
export async function ecosystemSnapshot(root: string): Promise<EcosystemStatus> {
  return buildEcosystemStatus({
    kitVersion: VERSION,
    root: await fs.realpath(root).catch(() => root),
    probes: { onPath: pathProbe(process.env), registry: registryProbe },
  });
}
