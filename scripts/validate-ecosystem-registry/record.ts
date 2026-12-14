// scripts/validate-ecosystem-registry/record.ts
// Pass 1: per-repository record checks. Each record is checked in a fixed order so that
// error output is deterministic: required keys, identity and uniqueness, collections,
// statuses, evidence, capability ownership, then integration rules.

import { checkConsumersAndDependencies, checkDistributions } from './collections.js';
import { ALLOWED_OWNERSHIP, NAME_RE, SLUG_RE, isString, oneOf } from './primitives.js';
import { checkCapability, checkIntegrationRules } from './semantics.js';
import { checkEvidence, checkStatuses } from './status.js';
import type { Fail } from './types.js';

/** State accumulated across records: duplicate detection and capability owners. */
export interface Seen {
  names: Set<string>;
  slugs: Set<string>;
  /** capability → label of its canonical owner (ADR-ECO-001) */
  capabilities: Map<string, string>;
}

const REQUIRED_RECORD_KEYS = [
  'name',
  'role',
  'ownership',
  'repository',
  'distributions',
  'consumers',
  'dependencies',
  'releaseAuthority',
  'adoptionStatus',
  'audit',
  'visibility',
  'archived',
  'integrationStatus',
  'evidence',
  'confidence',
];

/** Validates one entry of `repositories`. Records are checked in array order. */
export function checkRecord(entry: unknown, i: number, seen: Seen, fail: Fail): void {
  if (typeof entry !== 'object' || entry === null) {
    fail(`repositories[${i}]: expected an object`);
    return;
  }
  const r = entry as Record<string, unknown>;
  const label = isString(r.name) ? r.name : `repositories[${i}]`;
  checkRequiredKeys(label, r, fail);
  checkIdentity(label, r, seen, fail);
  checkDistributions(label, r.distributions, fail);
  checkConsumersAndDependencies(label, r, fail);
  checkStatuses(label, r, fail);
  checkEvidence(label, r, fail);
  checkCapability(label, r, seen.capabilities, fail);
  checkIntegrationRules(label, r, fail);
}

function checkRequiredKeys(label: string, r: Record<string, unknown>, fail: Fail): void {
  for (const key of REQUIRED_RECORD_KEYS) {
    if (!(key in r)) fail(`${label}: missing required key "${key}"`);
  }
}

/** name (kebab-case, unique), role, optional capability format, ownership and unique slug. */
function checkIdentity(label: string, r: Record<string, unknown>, seen: Seen, fail: Fail): void {
  if (!isString(r.name) || !NAME_RE.test(r.name)) {
    fail(`${label}: name must be lowercase kebab-case`);
  }
  if (seen.names.has(String(r.name))) fail(`${label}: duplicate name "${String(r.name)}"`);
  seen.names.add(String(r.name));
  if (!isString(r.role) || !NAME_RE.test(String(r.role))) {
    fail(`${label}: role must be lowercase kebab-case`);
  }
  if (r.capability !== undefined && (!isString(r.capability) || !NAME_RE.test(String(r.capability)))) {
    fail(`${label}: capability must be lowercase kebab-case`);
  }
  if (!oneOf(ALLOWED_OWNERSHIP, r.ownership)) {
    fail(`${label}: ownership must be one of ${ALLOWED_OWNERSHIP.join('|')}`);
  }
  if (!isString(r.repository) || !SLUG_RE.test(String(r.repository))) {
    fail(`${label}: repository must be an owner/name slug`);
  } else if (seen.slugs.has(String(r.repository))) {
    fail(`${label}: duplicate repository slug "${String(r.repository)}"`);
  } else {
    seen.slugs.add(String(r.repository));
  }
}
