// packages/cli/src/application/bootstrap/config-generator.ts
//
// Writes .agentic-mods/config.json for the agentic-mods gates. The check
// commands are the ones `kit init` derives for .ai-kit/project.yml, so the two
// files agree and no stack knowledge lives here.

import { existsSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import { generateProfile } from '@agentic-sdlc-kit/core';
import { escapeControls } from '../../output/index.js';

export type GateMode = 'warn' | 'enforce';

export class ConfigWriteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigWriteError';
  }
}

const EVIDENCE_STEPS = ['test', 'lint', 'typecheck'] as const;

export interface GeneratedConfig {
  readonly guard: { readonly confirmTier: 'button' };
  readonly evidence: {
    readonly required: string[];
    readonly commands: Record<string, string[][]>;
    readonly maxAgeMinutes: number;
    readonly gateMode: GateMode;
    readonly strength: { readonly required: boolean };
  };
  readonly contract: { readonly mode: GateMode };
  readonly architecture: { readonly mode: GateMode; readonly layers: string[] };
  readonly firewall: {
    readonly mode: GateMode;
    readonly allowHosts: string[];
    readonly allowProcesses: string[];
  };
}

/** The test, lint and typecheck commands `kit init` would write for this scan. */
function evidenceCommands(scan: RepositoryScan): Record<string, string[][]> {
  const profile = generateProfile(scan);
  // A repository with no detected stack has no checks to require.
  if (!profile.ok) return {};
  const commands: Record<string, string[][]> = {};
  for (const step of EVIDENCE_STEPS) {
    const argvs = profile.value.commands[step];
    if (argvs !== undefined && argvs.length > 0) commands[step] = argvs.map((argv) => [...argv]);
  }
  return commands;
}

/** The config for this scan in the given gate mode: the checks it requires and the programs the firewall allows. */
function buildConfig(scan: RepositoryScan, mode: GateMode): GeneratedConfig {
  const commands = evidenceCommands(scan);
  const programs = new Set([
    'git',
    ...Object.values(commands).flatMap((argvs) => argvs.map((argv) => argv[0]!)),
  ]);
  return {
    guard: { confirmTier: 'button' },
    evidence: {
      required: Object.keys(commands),
      commands,
      maxAgeMinutes: 30,
      gateMode: mode,
      strength: { required: false },
    },
    contract: { mode },
    architecture: { mode, layers: [] },
    firewall: { mode, allowHosts: [], allowProcesses: [...programs] },
  };
}

/** Whether the path is a symbolic link; a failure other than a missing entry (a file where the folder should be, say) is reported with the path. */
function isLink(file: string): boolean {
  try {
    return lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? 'unknown error';
    throw new ConfigWriteError(`cannot write ${escapeControls(file)}: ${code}`);
  }
}

/** Refuses a link in the config's path: writing through one changes whatever it points at, even when the target is missing. */
export function assertNoConfigLink(root: string): void {
  const dir = path.join(root, '.agentic-mods');
  for (const link of [dir, path.join(dir, 'config.json')]) {
    if (isLink(link)) {
      throw new ConfigWriteError(
        `refusing to write through the symbolic link ${escapeControls(link)}`,
      );
    }
  }
}

/** Writes the config for the scanned repository unless one exists (or `force`); a dry run writes nothing. */
export async function generateConfig(
  scan: RepositoryScan,
  options: { mode: GateMode; force: boolean; dryRun?: boolean },
): Promise<{ written: boolean; path: string }> {
  const configPath = path.join(scan.root, '.agentic-mods', 'config.json');
  assertNoConfigLink(scan.root);
  if ((existsSync(configPath) && !options.force) || options.dryRun)
    return { written: false, path: configPath };

  mkdirSync(path.dirname(configPath), { recursive: true });
  writeFileSync(configPath, `${JSON.stringify(buildConfig(scan, options.mode), null, 2)}\n`);
  return { written: true, path: configPath };
}
