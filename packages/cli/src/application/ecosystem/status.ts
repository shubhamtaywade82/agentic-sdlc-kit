// packages/cli/src/application/ecosystem/status.ts
//
// Builds the `ecosystem-status/1` snapshot. The kit names no technology here (ADR-0023 §4): the
// links it can observe are the kit itself, the memory kit by its launcher, and every server in the
// user MCP registry, each checked by its launch command. Every probe is a filesystem read; no
// process is spawned and no server is contacted (DEP-07). The probes are injected for tests.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  ECOSYSTEM_STATUS_SCHEMA_VERSION,
  EcosystemStatusSchema,
  type EcosystemComponent,
  type EcosystemStatus,
} from '@agentic-sdlc-kit/contracts';

/** One registered MCP server as the registry records it: its id and the command that launches it. */
export interface RegisteredServer {
  readonly id: string;
  readonly enabled: boolean;
  readonly command: string;
}

export interface EcosystemProbes {
  /** True when an executable with this name is on PATH. */
  readonly onPath: (name: string) => Promise<boolean>;
  /** The user MCP registry, or the reason it cannot be read. */
  readonly registry: () => Promise<{ ok: true; servers: readonly RegisteredServer[] } | { ok: false; error: string }>;
}

export interface EcosystemInput {
  readonly kitVersion: string;
  readonly root: string;
  readonly probes: EcosystemProbes;
}

const MEMORY_LAUNCHER = 'agent-memory';

/** Builds the snapshot. An unreadable registry is reported as a missing component, never as linked. */
export async function buildEcosystemStatus(input: EcosystemInput): Promise<EcosystemStatus> {
  const { probes } = input;
  const components: EcosystemComponent[] = [
    { id: 'agentic-sdlc-kit', present: true, source: 'self', detail: `kit ${input.kitVersion}` },
    await launcherComponent('agent-memory-kit', MEMORY_LAUNCHER, probes),
    ...(await registryComponents(probes)),
  ];
  return EcosystemStatusSchema.parse({
    schemaVersion: ECOSYSTEM_STATUS_SCHEMA_VERSION,
    kitVersion: input.kitVersion,
    root: input.root,
    components,
  });
}

/** The outcome of one PATH check. A probe that throws could not run, so the component is missing, with the reason. */
interface PathCheck {
  readonly present: boolean;
  readonly note: string;
}

type RegistryRead = Awaited<ReturnType<EcosystemProbes['registry']>>;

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

async function registryComponents(probes: EcosystemProbes): Promise<EcosystemComponent[]> {
  const registry = await readRegistry(probes);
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

async function readRegistry(probes: EcosystemProbes): Promise<RegistryRead> {
  try {
    return await probes.registry();
  } catch (error) {
    return { ok: false, error: `cannot read user MCP registry: ${errorText(error)}` };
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

/** Renders the human report: one line per component with its evidence. */
export function formatEcosystemStatus(status: EcosystemStatus): string {
  const rows = status.components.map(
    (c) => `  ${c.present ? '[linked]  ' : '[missing] '}${c.id.padEnd(22)} ${c.detail} (${c.source})`,
  );
  return [`NEMESIS ecosystem · kit ${status.kitVersion}`, ...rows, ''].join('\n');
}
