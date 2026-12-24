// packages/cli/src/application/bootstrap/config-generator.ts
//
// Writes .agentic-mods/config.json for the agentic-mods gates. The check
// commands are the ones `kit init` derives for .ai-kit/project.yml, so the two
// files agree and no stack knowledge lives here.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import { generateProfile } from '@agentic-sdlc-kit/core';

export type GateMode = 'warn' | 'enforce';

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

/** Writes the config for the scanned repository unless one exists (or `force`); a dry run writes nothing. */
export async function generateConfig(
  scan: RepositoryScan,
  options: { mode: GateMode; force: boolean; dryRun?: boolean },
): Promise<{ written: boolean; path: string }> {
  const configPath = path.join(scan.root, '.agentic-mods', 'config.json');
  if ((existsSync(configPath) && !options.force) || options.dryRun)
    return { written: false, path: configPath };

  const commands = evidenceCommands(scan);
  const programs = new Set([
    'git',
    ...Object.values(commands).flatMap((argvs) => argvs.map((argv) => argv[0]!)),
  ]);
  const config: GeneratedConfig = {
    guard: { confirmTier: 'button' },
    evidence: {
      required: Object.keys(commands),
      commands,
      maxAgeMinutes: 30,
      gateMode: options.mode,
      strength: { required: false },
    },
    contract: { mode: options.mode },
    architecture: { mode: options.mode, layers: [] },
    firewall: { mode: options.mode, allowHosts: [], allowProcesses: [...programs] },
  };

  mkdirSync(path.dirname(configPath), { recursive: true });
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  return { written: true, path: configPath };
}
