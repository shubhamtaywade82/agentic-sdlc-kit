// packages/cli/src/application/bootstrap/mod-profile.ts

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { HostId } from './host-detection.js';

interface ProfileManifest {
  readonly id: string;
  readonly mods: readonly string[];
}

function profilePath(profile: string): string {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'packs', 'mod-profiles', `${profile}.json`);
}

export function loadProfile(profile: string): ProfileManifest {
  const file = profilePath(profile);
  if (!existsSync(file)) throw new Error(`unknown profile: ${profile}`);
  return JSON.parse(readFileSync(file, 'utf8')) as ProfileManifest;
}

export async function applyModProfile(
  profile: string,
  options: { dryRun: boolean; host: HostId },
): Promise<{ enabled: string[]; disabled: string[]; skipped: string[] }> {
  const manifest = loadProfile(profile);
  const profileMods = manifest.mods.map((mod) => `${mod}@agentic-mods`);

  if (options.host !== 'claude-code') {
    return { enabled: [], disabled: [], skipped: profileMods };
  }

  const raw = execFileSync('claude', ['plugin', 'list', '--json'], { encoding: 'utf8' });
  const plugins = JSON.parse(raw) as Array<{ id: string }>;
  const agentic = plugins
    .map((plugin) => plugin.id)
    .filter((id) => id.endsWith('@agentic-mods'));

  const wanted = new Set(profileMods);
  const toDisable = agentic.filter((id) => !wanted.has(id));
  const toEnable = profileMods;

  if (!options.dryRun) {
    for (const id of toDisable) {
      execFileSync('claude', ['plugin', 'disable', id], { stdio: 'pipe' });
    }
    for (const id of toEnable) {
      execFileSync('claude', ['plugin', 'enable', id], { stdio: 'pipe' });
    }
  }

  return { enabled: toEnable, disabled: toDisable, skipped: [] };
}