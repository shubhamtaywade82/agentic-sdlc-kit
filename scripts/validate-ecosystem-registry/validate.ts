// scripts/validate-ecosystem-registry/validate.ts
// Orchestrates structural and semantic validation of a parsed registry.

import {
  checkAliases,
  checkCountClaims,
  checkObservations,
  checkRunDateStaleness,
  checkSourceCommit,
} from './evidence.js';
import { checkRecord, type Seen } from './record.js';
import { checkReferences } from './references.js';
import { checkInventory, checkTopLevel } from './top-level.js';
import type { Fail, ValidateOptions, ValidationResult } from './types.js';

/**
 * Structural + semantic validation of a parsed registry. Returns every rule
 * violation; an empty error list means the registry is valid.
 *
 * REG-016 options, each checked only when given so that callers stay deterministic:
 * `observed` (generated evidence) adds coverage and count-claim rules, `today` adds
 * staleness on the run date, `registryCommits` adds the sourceCommit provenance rule.
 */
export function validateRegistry(input: unknown, options: ValidateOptions = {}): ValidationResult {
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
  if (
    inv &&
    typeof inv.scanDate === 'string' &&
    typeof reg.updated === 'string' &&
    inv.scanDate > reg.updated
  ) {
    fail('inventoryEvidence.scanDate: must not be later than registry.updated');
  }
  if (
    inv &&
    typeof inv.maxStalenessDays === 'number' &&
    typeof inv.scanDate === 'string' &&
    typeof reg.updated === 'string'
  ) {
    const msDay = 24 * 60 * 60 * 1000;
    const scan = new Date(inv.scanDate).getTime();
    const upd = new Date(reg.updated).getTime();
    if (
      Number.isFinite(scan) &&
      Number.isFinite(upd) &&
      (upd - scan) / msDay > inv.maxStalenessDays
    ) {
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
  checkAliases(repos, fail);
  if (options.observed !== undefined) {
    checkObservations(reg, options.observed, fail);
    checkCountClaims(reg, options.observed, fail);
  }
  if (options.today !== undefined) {
    const observed =
      typeof options.observed === 'object' && options.observed !== null
        ? (options.observed as Record<string, unknown>)
        : undefined;
    checkRunDateStaleness(reg, observed, options.today, fail);
  }
  if (options.registryCommits !== undefined) checkSourceCommit(reg, options.registryCommits, fail);
  return { ok: errors.length === 0, errors };
}
