// packages/cli/src/application/ecosystem/snapshot.ts
//
// The one place the live ecosystem snapshot is assembled. `kit ecosystem status` and the `kit_ecosystem_status`
// agent tool both call it, so a host and a person read the same answer. It reads files and PATH only and starts no
// process (DEP-07).

import { promises as fs } from 'node:fs';
import os from 'node:os';
import { readInstalledPacks } from '@agentic-sdlc-kit/core';
import type { EcosystemStatus } from '@agentic-sdlc-kit/contracts';
import { loadUserRegistry } from '../external-mcp/user-registry.js';
import { livePacks, loadPacks } from '../first-party-packs.js';
import { VERSION } from '../version.js';
import { readKitBridgeSettings } from './claude-settings.js';
import { buildEcosystemStatus, pathProbe, type EcosystemProbes } from './status.js';

const registryProbe: EcosystemProbes['registry'] = async () => {
  const loaded = await loadUserRegistry();
  return loaded.ok
    ? { ok: true, servers: loaded.config.servers.map((s) => ({ id: s.id, enabled: s.enabled, command: s.command })) }
    : { ok: false, error: loaded.error };
};

/** A pin that is not `verified`, and every loader refusal, is a problem: the registry is not fully trustworthy. */
const packsProbe: EcosystemProbes['packs'] = async (root) => {
  const read = await readInstalledPacks(root);
  return {
    ok: true,
    verified: read.entries.filter((e) => e.state === 'verified').map((e) => e.id),
    problems: [
      ...read.entries.filter((e) => e.state !== 'verified').map((e) => `${e.id} is ${e.state}`),
      ...read.diagnostics.map((d) => `${d.refusal}: ${d.message}`),
    ],
  };
};

/** Only packs detected in this repository count: a stack the repository does not use provides nothing here. */
const codeIntelligenceProbe: EcosystemProbes['codeIntelligence'] = async (root) => {
  const load = await loadPacks(root);
  const links = livePacks(load).flatMap((pack) => {
    const contribution = pack.manifest.codeIntelligence;
    return contribution === undefined ? [] : [{ packId: pack.manifest.id, serverId: contribution.serverId }];
  });
  return { ok: true, links };
};

/** The snapshot for the repository at `root`, with the root resolved so a symlinked checkout reads the same. */
export async function ecosystemSnapshot(root: string): Promise<EcosystemStatus> {
  return buildEcosystemStatus({
    kitVersion: VERSION,
    root: await fs.realpath(root).catch(() => root),
    probes: {
      onPath: pathProbe(process.env),
      registry: registryProbe,
      packs: packsProbe,
      codeIntelligence: codeIntelligenceProbe,
      modSettings: (root) => readKitBridgeSettings(root, os.homedir()),
    },
  });
}
