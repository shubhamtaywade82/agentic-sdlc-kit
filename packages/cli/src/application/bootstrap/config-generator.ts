// packages/cli/src/application/bootstrap/config-generator.ts

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export type GateMode = 'warn' | 'enforce';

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
  readonly firewall: { readonly mode: GateMode; readonly allowHosts: string[]; readonly allowProcesses: string[] };
}

function detectCommands(root: string): { required: string[]; commands: Record<string, string[][]>; processes: string[] } {
  const gemfile = path.join(root, 'Gemfile');
  if (existsSync(gemfile)) {
    try {
      const text = readFileSync(gemfile, 'utf8');
      if (/gem\s+['"]rails['"]/.test(text)) {
        return {
          required: ['test', 'lint'],
          commands: {
            test: [['bundle', 'exec', 'rspec']],
            lint: [['bundle', 'exec', 'rubocop']],
          },
          processes: ['git', 'bundle', 'rspec', 'rubocop'],
        };
      }
    } catch {
      // Fall through.
    }
  }

  const packageJsonPath = path.join(root, 'package.json');
  if (existsSync(packageJsonPath)) {
    try {
      const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { scripts?: Record<string, string> };
      const required: string[] = [];
      const commands: Record<string, string[][]> = {};
      const processes = ['git', 'npm', 'npx', 'node'];
      if (pkg.scripts?.test) {
        required.push('test');
        commands.test = [['npm', 'test']];
      }
      if (pkg.scripts?.lint) {
        required.push('lint');
        commands.lint = [['npm', 'run', 'lint']];
      }
      if (pkg.scripts?.typecheck) {
        required.push('typecheck');
        commands.typecheck = [['npm', 'run', 'typecheck']];
      } else if (existsSync(path.join(root, 'tsconfig.json'))) {
        required.push('typecheck');
        commands.typecheck = [['npx', 'tsc', '--noEmit']];
      }
      if (required.length > 0) return { required, commands, processes };
    } catch {
      // Fall through.
    }
  }

  return {
    required: [],
    commands: {},
    processes: ['git'],
  };
}

export async function generateConfig(
  root: string,
  options: { mode: GateMode; force: boolean; dryRun?: boolean },
): Promise<{ written: boolean; path: string }> {
  const configPath = path.join(root, '.agentic-mods', 'config.json');
  if (existsSync(configPath) && !options.force) {
    return { written: false, path: configPath };
  }

  const detected = detectCommands(root);
  const config: GeneratedConfig = {
    guard: { confirmTier: 'button' },
    evidence: {
      required: detected.required,
      commands: detected.commands,
      maxAgeMinutes: 30,
      gateMode: options.mode,
      strength: { required: false },
    },
    contract: { mode: options.mode },
    architecture: { mode: options.mode, layers: [] },
    firewall: {
      mode: options.mode,
      allowHosts: [],
      allowProcesses: detected.processes,
    },
  };

  if (options.dryRun) return { written: false, path: configPath };

  mkdirSync(path.dirname(configPath), { recursive: true });
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  return { written: true, path: configPath };
}