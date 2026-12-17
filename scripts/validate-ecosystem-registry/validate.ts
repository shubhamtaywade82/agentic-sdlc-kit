// scripts/validate-ecosystem-registry/validate.ts
// Orchestrates structural and semantic validation of a parsed registry.

import { checkRecord, type Seen } from './record.js';
import { checkReferences } from './references.js';
import { checkInventory, checkTopLevel } from './top-level.js';
import type { Fail, ValidationResult } from './types.js';

/**
 * Structural + semantic validation of a parsed registry. Returns every rule
 * violation; an empty error list means the registry is valid.
 */
export function validateRegistry(input: unknown): ValidationResult {
  const errors: string[] = [];
  const fail: Fail = (msg) => {
    errors.push(msg);
  };

  if (typeof input !== 'object' || input === null) {
    return { ok: false, errors: ['registry: expected a JSON object'] };
  }
  const reg = input as Record<string, unknown>;
  checkTopLevel(reg, fail);
  checkInventory(reg.inventoryEvidence, fail);
  const inv = reg.inventoryEvidence as Record<string, unknown> | undefined;
  if (inv && typeof inv.scanDate === 'string' && typeof reg.updated === 'string' && inv.scanDate > reg.updated) {
    fail('inventoryEvidence.scanDate: must not be later than registry.updated');
  }
  if (inv && typeof inv.maxStalenessDays === 'number' && typeof inv.scanDate === 'string' && typeof reg.updated === 'string') {
    const msDay = 24 * 60 * 60 * 1000;
    const scan = new Date(inv.scanDate).getTime();
    const upd = new Date(reg.updated).getTime();
    if (Number.isFinite(scan) && Number.isFinite(upd) && (upd - scan) / msDay > inv.maxStalenessDays) {
      fail(`inventoryEvidence: scanDate is older than maxStalenessDays (${inv.maxStalenessDays})`);
    }
  }

  const repos = reg.repositories;
  if (!Array.isArray(repos) || repos.length === 0) {
    fail('repositories: expected a non-empty array');
    return { ok: false, errors };
  }

  const seen: Seen = { names: new Set(), slugs: new Set(), capabilities: new Map() };
  repos.forEach((entry: unknown, i: number) => {
    checkRecord(entry, i, seen, fail);
  });
  repos.forEach((entry: unknown) => {
    checkReferences(entry, seen.names, fail);
  });
  return { ok: errors.length === 0, errors };
}
