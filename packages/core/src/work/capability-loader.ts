// packages/core/src/work/capability-loader.ts
//
// Universal work orchestration — capability loader.
//
// Loads CapabilityDescriptor entries from machine-readable JSON files
// in the capabilities/ directory. This enables discovery of capabilities
// without hardcoding them in TypeScript.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { CapabilityDescriptor } from '@agentic-sdlc-kit/contracts';
import { CapabilityDescriptorSchema } from '@agentic-sdlc-kit/contracts';

export interface CapabilityLoadResult {
  readonly descriptors: CapabilityDescriptor[];
  readonly errors: string[];
  readonly source: string;
}

/**
 * Load capabilities from a JSON file.
 *
 * Expected format: { "schemaVersion": 1, "capabilities": [...] }
 */
export async function loadCapabilitiesFromFile(filePath: string): Promise<CapabilityLoadResult> {
  const errors: string[] = [];
  const descriptors: CapabilityDescriptor[] = [];

  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);

    if (!parsed.capabilities || !Array.isArray(parsed.capabilities)) {
      errors.push(`${filePath}: missing "capabilities" array`);
      return { descriptors, errors, source: filePath };
    }

    const topLevelSchemaVersion = parsed.schemaVersion ?? 1;
    for (const cap of parsed.capabilities) {
      // Inject top-level schemaVersion if not present on individual capability
      if (cap.schemaVersion === undefined) {
        cap.schemaVersion = topLevelSchemaVersion;
      }
      const result = CapabilityDescriptorSchema.safeParse(cap);
      if (result.success) {
        descriptors.push(result.data);
      } else {
        errors.push(`${filePath}: invalid capability: ${result.error.message}`);
      }
    }
  } catch (err) {
    errors.push(`${filePath}: ${err instanceof Error ? err.message : String(err)}`);
  }

  return { descriptors, errors, source: filePath };
}

/**
 * Load all capabilities from a directory.
 *
 * Scans for *.json files and loads each one.
 */
export async function loadCapabilitiesFromDirectory(dirPath: string): Promise<CapabilityLoadResult> {
  const allDescriptors: CapabilityDescriptor[] = [];
  const allErrors: string[] = [];

  try {
    const entries = await fs.readdir(dirPath);
    for (const entry of entries) {
      if (!entry.endsWith('.json')) continue;
      const filePath = path.join(dirPath, entry);
      const result = await loadCapabilitiesFromFile(filePath);
      allDescriptors.push(...result.descriptors);
      allErrors.push(...result.errors);
    }
  } catch (err) {
    allErrors.push(`${dirPath}: ${err instanceof Error ? err.message : String(err)}`);
  }

  return { descriptors: allDescriptors, errors: allErrors, source: dirPath };
}

/**
 * Load capabilities from the standard locations:
 * 1. <projectRoot>/capabilities/*.json
 * 2. <home>/.agentic-sdlc-kit/capabilities/*.json
 */
export async function loadCapabilities(projectRoot: string, home?: string): Promise<CapabilityLoadResult> {
  const allDescriptors: CapabilityDescriptor[] = [];
  const allErrors: string[] = [];

  // Project-local capabilities
  const projectCaps = await loadCapabilitiesFromDirectory(path.join(projectRoot, 'capabilities'));
  allDescriptors.push(...projectCaps.descriptors);
  allErrors.push(...projectCaps.errors);

  // Global capabilities
  if (home) {
    const globalCaps = await loadCapabilitiesFromDirectory(path.join(home, '.agentic-sdlc-kit', 'capabilities'));
    allDescriptors.push(...globalCaps.descriptors);
    allErrors.push(...globalCaps.errors);
  }

  // Deduplicate by id (project-local takes precedence)
  const seen = new Set<string>();
  const unique: CapabilityDescriptor[] = [];
  for (const cap of allDescriptors) {
    if (!seen.has(cap.id)) {
      seen.add(cap.id);
      unique.push(cap);
    }
  }

  return { descriptors: unique, errors: allErrors, source: 'combined' };
}
