// packages/cli/src/commands/install/plugins.ts
// Ownership entries for the runtime plugins the install linked. The plugin link is what
// HOST_INTEGRATIONS.md documents: plugins land in `<project>/.claude/plugins/`.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { OwnershipEntry } from '@agentic-sdlc-kit/contracts';
import { VERSION } from '../../application/version.js';
import type { PluginLinkResult } from '../plugin-linker.js';
import { sha256 } from './util.js';

/**
 * Ownership hash for a plugin link: the content hash of the linked
 * plugin's identity file (what the symlink resolves to), NOT the hash
 * of the path string.
 */
async function pluginHashOf(pr: PluginLinkResult): Promise<string> {
  try {
    const pluginJson = await fs.readFile(
      path.join(pr.linkPath, '.claude-plugin', 'plugin.json'),
      'utf8',
    );
    return await sha256(pluginJson);
  } catch {
    return sha256(`${pr.name}:${pr.status}`);
  }
}

/** Entries for plugins that are linked now or were already linked; other outcomes own nothing. */
export async function pluginOwnershipEntries(
  targetRoot: string,
  results: readonly PluginLinkResult[],
  now: string,
): Promise<OwnershipEntry[]> {
  const entries: OwnershipEntry[] = [];
  for (const pr of results) {
    if (pr.status !== 'linked' && pr.status !== 'already-linked') continue;
    entries.push({
      packageId: 'agentic-sdlc-kit',
      packageVersion: VERSION,
      path: path.relative(targetRoot, pr.linkPath),
      sha256: await pluginHashOf(pr),
      installedAt: now,
      preserved: pr.status === 'already-linked',
      ...(pr.target !== undefined ? { target: pr.target } : {}),
    });
  }
  return entries;
}
