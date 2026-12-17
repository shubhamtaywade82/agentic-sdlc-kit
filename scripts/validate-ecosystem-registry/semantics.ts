// scripts/validate-ecosystem-registry/semantics.ts
// Record-local semantic rules: capability ownership, adjacent integration, archival state.

import { isString } from './primitives.js';
import type { Fail } from './types.js';

/**
 * One canonical owner per shared capability (ADR-ECO-001). Per-repository
 * roles (domain SDKs, skill packs) intentionally omit `capability`.
 */
export function checkCapability(
  label: string,
  r: Record<string, unknown>,
  capabilities: Map<string, string>,
  fail: Fail,
): void {
  if (isString(r.capability) && r.ownership === 'canonical') {
    if (capabilities.has(r.capability)) {
      fail(
        `${label}: capability "${r.capability}" already has a canonical owner (${capabilities.get(r.capability)}); one capability, one owner`,
      );
    } else {
      capabilities.set(r.capability, label);
    }
  }
  if (isString(r.capability) && r.ownership !== 'canonical') {
    fail(`${label}: capability "${r.capability}" is reserved for canonical owners`);
  }
}

/** Adjacent repositories must never claim a verified integration; archived ones must say so. */
export function checkIntegrationRules(label: string, r: Record<string, unknown>, fail: Fail): void {
  if (r.ownership === 'adjacent' && r.integrationStatus === 'verified') {
    fail(`${label}: adjacent repositories must not claim verified integration (plan A2)`);
  }
  const adoption = String(r.adoptionStatus);
  if (r.archived === true && !adoption.startsWith('archived') && adoption !== 'not-applicable') {
    fail(`${label}: archived repositories must use adoptionStatus "archived" or "not-applicable"`);
  }
}
