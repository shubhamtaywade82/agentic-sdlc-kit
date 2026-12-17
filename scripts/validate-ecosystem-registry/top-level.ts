// scripts/validate-ecosystem-registry/top-level.ts
// Top-level registry keys and the inventoryEvidence block.

import { ALLOWED_CONFIDENCE, DATE_RE, isString, oneOf } from './primitives.js';
import type { Fail } from './types.js';

/** Required top-level keys, schemaVersion and the registry-wide updated date. */
export function checkTopLevel(reg: Record<string, unknown>, fail: Fail): void {
  const missingTop = ['schemaVersion', 'updated', 'inventoryEvidence', 'repositories'].filter(
    (k) => !(k in reg),
  );
  for (const key of missingTop) fail(`registry: missing required key "${key}"`);
  if (reg.schemaVersion !== 1) {
    fail(`registry.schemaVersion: expected 1, got ${String(reg.schemaVersion)}`);
  }
  if (!isString(reg.updated) || !DATE_RE.test(reg.updated)) {
    fail('registry.updated: expected an ISO date (YYYY-MM-DD)');
  }
}

/** inventoryEvidence: required keys, dates, non-empty text and a closed confidence enum. */
export function checkInventory(value: unknown, fail: Fail): void {
  if (typeof value !== 'object' || value === null) {
    fail('inventoryEvidence: expected an object with scanDate, coverage, evidenceSource, confidence');
    return;
  }
  const inv = value as Record<string, unknown>;
  for (const key of ['scanDate', 'coverage', 'evidenceSource', 'confidence', 'sourceCommit']) {
    if (!(key in inv)) fail(`inventoryEvidence.${key}: missing`);
  }
  if (!isString(inv.scanDate) || !DATE_RE.test(inv.scanDate)) {
    fail('inventoryEvidence.scanDate: expected an ISO date');
  }
  if (!isString(inv.coverage) || inv.coverage.length === 0) {
    fail('inventoryEvidence.coverage: must not be empty');
  }
  if (!isString(inv.evidenceSource) || inv.evidenceSource.length === 0) {
    fail('inventoryEvidence.evidenceSource: must not be empty');
  }
  if (!oneOf(ALLOWED_CONFIDENCE, inv.confidence)) {
    fail(`inventoryEvidence.confidence: expected one of ${ALLOWED_CONFIDENCE.join('|')}`);
  }
  if (!isString(inv.sourceCommit) || !/^[0-9a-f]{7,40}$/.test(inv.sourceCommit)) {
    fail('inventoryEvidence.sourceCommit: expected a git commit SHA');
  }
  // scanDate must not be later than the registry's own updated date (checked in checkTopLevel via closure not available here; enforced by caller)
}
