// scripts/ecosystem-observe/facts.ts
//
// Repository-specific counts recorded beside the generic release and npm facts.

import type { FactProducer } from './types.js';

/**
 * agentic-mods registry/native-mods.json: entries under mods/ are native mods, entries
 * under plugins/ are Kit plugins vendored into Mods. Any other path fails closed.
 */
export function modsFacts(text: string): Record<string, number> {
  const parsed = JSON.parse(text) as { mods?: unknown };
  if (!Array.isArray(parsed.mods)) throw new Error('native-mods.json: expected a "mods" array');
  let nativeMods = 0;
  let vendoredKitPlugins = 0;
  for (const entry of parsed.mods as { path?: unknown }[]) {
    const p = typeof entry?.path === 'string' ? entry.path : '';
    if (p.startsWith('mods/')) nativeMods += 1;
    else if (p.startsWith('plugins/')) vendoredKitPlugins += 1;
    else throw new Error(`native-mods.json: entry path "${p}" is neither mods/ nor plugins/`);
  }
  return { nativeMods, vendoredKitPlugins, totalMods: parsed.mods.length };
}

/** Count producers keyed by registry name: the file to read at HEAD and how to count it. */
export const FACT_PRODUCERS: Record<string, FactProducer> = {
  'agentic-mods': { file: 'registry/native-mods.json', produce: modsFacts },
};
