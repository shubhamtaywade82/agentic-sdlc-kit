// packages/cli/src/application/ecosystem/claude-settings.ts
//
// Reads whether the kit-bridge Claude Code mod is enabled. Claude Code records plugin state in the
// `enabledPlugins` object of its settings files, keyed `<plugin>@<marketplace>` with a boolean value. The files
// are returned in precedence order (local, project, user) and the status builder takes the first decision. A
// missing file decides nothing; an unreadable or malformed one is an error, because an unknown state must never
// read as enabled. Reads only: no process is spawned.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { ModSetting, ProbeRead } from './status.js';

export const KIT_BRIDGE_PLUGIN = 'kit-bridge';

type SettingsRead = ProbeRead<{ readonly settings: readonly ModSetting[] }>;

/** The settings files that govern a repository for `root`, most specific first. */
export function settingsFiles(root: string, home: string): string[] {
  return [
    path.join(root, '.claude', 'settings.local.json'),
    path.join(root, '.claude', 'settings.json'),
    path.join(home, '.claude', 'settings.json'),
  ];
}

/** kit-bridge's decision in one parsed settings document, or undefined when the document does not decide it. */
export function decisionIn(document: unknown): boolean | undefined {
  if (typeof document !== 'object' || document === null) return undefined;
  const plugins = (document as { enabledPlugins?: unknown }).enabledPlugins;
  if (typeof plugins !== 'object' || plugins === null) return undefined;
  for (const [key, enabled] of Object.entries(plugins as Record<string, unknown>)) {
    if (key.split('@')[0] === KIT_BRIDGE_PLUGIN && typeof enabled === 'boolean') return enabled;
  }
  return undefined;
}

type FileRead = { readonly ok: true; readonly setting: ModSetting } | { readonly ok: false; readonly error: string };

async function readSettingsFile(file: string): Promise<FileRead> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, setting: { source: file, enabled: undefined } };
    return { ok: false, error: `cannot read ${file}: ${(error as Error).message}` };
  }
  try {
    return { ok: true, setting: { source: file, enabled: decisionIn(JSON.parse(text)) } };
  } catch {
    return { ok: false, error: `${file} is not valid JSON` };
  }
}

/** The kit-bridge decision in each settings file that governs `root`. One unreadable file fails the whole read. */
export async function readKitBridgeSettings(root: string, home: string): Promise<SettingsRead> {
  const reads = await Promise.all(settingsFiles(root, home).map(readSettingsFile));
  const failure = reads.find((r): r is Extract<FileRead, { ok: false }> => !r.ok);
  if (failure !== undefined) return { ok: false, error: failure.error };
  return { ok: true, settings: reads.flatMap((r) => (r.ok ? [r.setting] : [])) };
}
