// packages/cli/src/application/ecosystem/status.ts
//
// Builds the `ecosystem-status/1` snapshot. The kit names no technology here (ADR-0023 §4): the only
// companions it names are the memory kit's launcher and the kit-bridge mod. Every other link is reached
// through data: each server in the user MCP registry (checked by its launch command), the verified project
// packs, and the code-intelligence provider a detected pack declares. Every probe is a filesystem read; no
// process is spawned and no server is contacted (DEP-07). The probes are injected for tests.
//
// A link that cannot be read is reported missing with its reason, never as linked.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  ECOSYSTEM_STATUS_SCHEMA_VERSION,
  EcosystemStatusSchema,
  type EcosystemComponent,
  type EcosystemStatus,
} from '@agentic-sdlc-kit/contracts';
import { escapeControls } from '../../output/index.js';

/** One registered MCP server as the registry records it: its id and the command that launches it. */
export interface RegisteredServer {
  readonly id: string;
  readonly enabled: boolean;
  readonly command: string;
}

/** A probe's outcome: its facts when it could read them, or the reason it could not. */
export type ProbeRead<T> = ({ readonly ok: true } & T) | { readonly ok: false; readonly error: string };

/** The project's installed packs: verified ids, and every reason the registry is not fully trustworthy. */
export interface PackRead {
  readonly verified: readonly string[];
  readonly problems: readonly string[];
}

/** A code-intelligence contribution: the detected pack that declares it, and the server that serves it. */
export interface CodeIntelligenceLink {
  readonly packId: string;
  readonly serverId: string;
}

/** kit-bridge's enabled state in one Claude settings file. `undefined` means that file does not decide it. */
export interface ModSetting {
  readonly source: string;
  readonly enabled: boolean | undefined;
}

type RegistryRead = ProbeRead<{ readonly servers: readonly RegisteredServer[] }>;

export interface EcosystemProbes {
  /** True when an executable with this name is on PATH. */
  readonly onPath: (name: string) => Promise<boolean>;
  /** The user MCP registry, or the reason it cannot be read. */
  readonly registry: () => Promise<RegistryRead>;
  /** The project's installed packs under `root`. */
  readonly packs: (root: string) => Promise<ProbeRead<PackRead>>;
  /** The code-intelligence contributions of the packs detected under `root`. */
  readonly codeIntelligence: (root: string) => Promise<ProbeRead<{ readonly links: readonly CodeIntelligenceLink[] }>>;
  /** kit-bridge's `enabledPlugins` entries in each Claude settings file that governs `root`, in precedence order. */
  readonly modSettings: (root: string) => Promise<ProbeRead<{ readonly settings: readonly ModSetting[] }>>;
}

export interface EcosystemInput {
  readonly kitVersion: string;
  readonly root: string;
  readonly probes: EcosystemProbes;
}

const MEMORY_LAUNCHER = 'agent-memory';
const MOD_ID = 'kit-bridge-mod';

/** Builds the snapshot. Every link is reported, present or missing, with the evidence behind the answer. */
export async function buildEcosystemStatus(input: EcosystemInput): Promise<EcosystemStatus> {
  const { probes, root } = input;
  const registry = await readOr(() => probes.registry(), 'user MCP registry');
  const components: EcosystemComponent[] = [
    { id: 'agentic-sdlc-kit', present: true, source: 'self', detail: `kit ${input.kitVersion}` },
    await launcherComponent('agent-memory-kit', MEMORY_LAUNCHER, probes),
    ...(await registryComponents(registry, probes)),
    await packsComponent(root, probes),
    await codeIntelligenceComponent(root, registry, probes),
    await modComponent(root, probes),
  ];
  return EcosystemStatusSchema.parse({
    schemaVersion: ECOSYSTEM_STATUS_SCHEMA_VERSION,
    kitVersion: input.kitVersion,
    root,
    components,
  });
}

/** The outcome of one PATH check. A probe that throws could not run, so the component is missing, with the reason. */
interface PathCheck {
  readonly present: boolean;
  readonly note: string;
}

async function checkOnPath(probes: EcosystemProbes, name: string): Promise<PathCheck> {
  try {
    const present = await probes.onPath(name);
    return { present, note: present ? `${name} is on PATH` : `${name} is not on PATH` };
  } catch (error) {
    return { present: false, note: `${name} could not be checked: ${errorText(error)}` };
  }
}

async function launcherComponent(id: string, launcher: string, probes: EcosystemProbes): Promise<EcosystemComponent> {
  const check = await checkOnPath(probes, launcher);
  return { id, present: check.present, source: 'path', detail: check.note };
}

async function registryComponents(registry: RegistryRead, probes: EcosystemProbes): Promise<EcosystemComponent[]> {
  if (!registry.ok) {
    return [{ id: 'mcp-registry', present: false, source: 'user-registry', detail: registry.error }];
  }
  return Promise.all(
    registry.servers
      .filter((s) => s.enabled)
      .map(async (s) => {
        const check = await checkOnPath(probes, s.command);
        return { id: s.id, present: check.present, source: 'user-registry', detail: `registered; ${check.note}` };
      }),
  );
}

async function packsComponent(root: string, probes: EcosystemProbes): Promise<EcosystemComponent> {
  const id = 'project-packs';
  const read = await readOr(() => probes.packs(root), 'pack registry');
  if (!read.ok) return { id, present: false, source: 'pack-lock', detail: read.error };
  if (read.problems.length > 0) {
    return { id, present: false, source: 'pack-lock', detail: `pack registry has problems: ${read.problems.join('; ')}` };
  }
  if (read.verified.length === 0) {
    return { id, present: false, source: 'pack-lock', detail: 'no pack is installed in .ai-kit/packs' };
  }
  return { id, present: true, source: 'pack-lock', detail: `verified: ${read.verified.join(', ')}` };
}

async function codeIntelligenceComponent(
  root: string,
  registry: RegistryRead,
  probes: EcosystemProbes,
): Promise<EcosystemComponent> {
  const id = 'code-intelligence';
  const read = await readOr(() => probes.codeIntelligence(root), 'detected packs');
  if (!read.ok) return { id, present: false, source: 'loaded-packs', detail: read.error };
  if (read.links.length === 0) {
    return { id, present: false, source: 'loaded-packs', detail: 'no detected pack declares a code-intelligence provider' };
  }
  if (!registry.ok) {
    return { id, present: false, source: 'loaded-packs', detail: `provider servers cannot be checked: ${registry.error}` };
  }
  const checks = await Promise.all(read.links.map((link) => linkComponent(link, registry.servers, probes)));
  return checks.find((c) => c.present) ?? { id, present: false, source: 'loaded-packs', detail: checks.map((c) => c.detail).join('; ') };
}

async function linkComponent(
  link: CodeIntelligenceLink,
  servers: readonly RegisteredServer[],
  probes: EcosystemProbes,
): Promise<EcosystemComponent> {
  const id = 'code-intelligence';
  const server = servers.find((s) => s.id === link.serverId && s.enabled);
  if (server === undefined) {
    return {
      id,
      present: false,
      source: 'loaded-packs',
      detail: `${link.packId} names provider server ${link.serverId}, which is not registered and enabled`,
    };
  }
  const check = await checkOnPath(probes, server.command);
  return { id, present: check.present, source: 'loaded-packs', detail: `${link.packId} provider ${link.serverId}: registered; ${check.note}` };
}

/**
 * kit-bridge is present only when a settings file enables it. The first file that decides the plugin wins, so a
 * project can disable a user-enabled mod. An unreadable settings file is missing, not enabled.
 */
async function modComponent(root: string, probes: EcosystemProbes): Promise<EcosystemComponent> {
  const read = await readOr(() => probes.modSettings(root), 'Claude settings');
  if (!read.ok) return { id: MOD_ID, present: false, source: 'claude-settings', detail: read.error };
  const decided = read.settings.find((s) => s.enabled !== undefined);
  if (decided === undefined) {
    return { id: MOD_ID, present: false, source: 'claude-settings', detail: 'kit-bridge is not enabled in any Claude settings file' };
  }
  return {
    id: MOD_ID,
    present: decided.enabled === true,
    source: 'claude-settings',
    detail: `${decided.enabled ? 'enabled' : 'disabled'} in ${decided.source}`,
  };
}

/** Runs one probe. A throw is a failed read, reported with its reason, never an unhandled error. */
async function readOr<T>(read: () => Promise<ProbeRead<T>>, label: string): Promise<ProbeRead<T>> {
  try {
    return await read();
  } catch (error) {
    return { ok: false, error: `cannot read ${label}: ${errorText(error)}` };
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Probes PATH by scanning its directories. It checks existence and the execute bit only; it never runs the file. */
export function pathProbe(env: NodeJS.ProcessEnv): (name: string) => Promise<boolean> {
  const dirs = (env.PATH ?? '').split(path.delimiter).filter((d) => d.length > 0);
  return async (name) => {
    if (name.includes(path.sep)) return fs.access(name, fs.constants.X_OK).then(() => true, () => false);
    for (const dir of dirs) {
      try {
        await fs.access(path.join(dir, name), fs.constants.X_OK);
        return true;
      } catch {
        // Not in this directory: keep scanning PATH.
      }
    }
    return false;
  };
}

/** Renders the human report: one line per component with its evidence. Text is escaped per row, so the row breaks survive. */
export function formatEcosystemStatus(status: EcosystemStatus): string {
  const rows = status.components.map(
    (c) =>
      `  ${c.present ? '[linked]  ' : '[missing] '}${escapeControls(c.id).padEnd(22)} ${escapeControls(c.detail)} (${c.source})`,
  );
  return [`NEMESIS ecosystem · kit ${status.kitVersion}`, ...rows, ''].join('\n');
}
