// scripts/validate-ecosystem-registry/collections.ts
// Array-valued repository fields: distributions, consumers and dependencies.

import {
  ALLOWED_DISTRIBUTION_TYPES,
  ALLOWED_INTEGRATION,
  NAME_RE,
  PACKAGE_RE,
  isString,
  oneOf,
} from './primitives.js';
import type { Fail } from './types.js';

/** distributions: typed entries, a path for github-action, string fields, npm package names. */
export function checkDistributions(label: string, value: unknown, fail: Fail): void {
  if (!Array.isArray(value)) {
    fail(`${label}: distributions must be an array`);
    return;
  }
  (value as Record<string, unknown>[]).forEach((d, j) => {
    checkDistribution(`${label}.distributions[${j}]`, d, fail);
  });
}

function checkDistribution(at: string, d: Record<string, unknown>, fail: Fail): void {
  if (!oneOf(ALLOWED_DISTRIBUTION_TYPES, d?.type)) {
    fail(`${at}: type must be one of ${ALLOWED_DISTRIBUTION_TYPES.join('|')}`);
  }
  if (d?.type === 'github-action' && !isString(d?.path)) {
    fail(`${at}: github-action requires a path`);
  }
  for (const pkey of ['name', 'path', 'workspace'] as const) {
    const val = d?.[pkey];
    if (val !== undefined && !isString(val)) fail(`${at}: ${pkey} must be a string`);
  }
  if (Array.isArray(d?.publicPackages)) {
    checkPublicPackages(at, d.publicPackages as unknown[], fail);
  }
}

function checkPublicPackages(at: string, packages: unknown[], fail: Fail): void {
  packages.forEach((p, k) => {
    if (!isString(p) || !PACKAGE_RE.test(p)) {
      fail(`${at}.publicPackages[${k}]: invalid npm package name "${String(p)}"`);
    }
  });
}

/** consumers (array of names) and dependencies (typed entries). */
export function checkConsumersAndDependencies(
  label: string,
  r: Record<string, unknown>,
  fail: Fail,
): void {
  if (!Array.isArray(r.consumers)) fail(`${label}: consumers must be an array`);
  checkDependencies(label, r.dependencies, fail);
}

function checkDependencies(label: string, value: unknown, fail: Fail): void {
  if (!Array.isArray(value)) {
    fail(`${label}: dependencies must be an array`);
    return;
  }
  (value as Record<string, unknown>[]).forEach((d, j) => {
    checkDependency(`${label}.dependencies[${j}]`, d, fail);
  });
}

function checkDependency(at: string, d: Record<string, unknown>, fail: Fail): void {
  if (!isString(d?.name) || !NAME_RE.test(String(d?.name))) {
    fail(`${at}: name must be lowercase kebab-case`);
  }
  if (!oneOf(ALLOWED_INTEGRATION, d?.integrationStatus)) {
    fail(`${at}: integrationStatus must be one of ${ALLOWED_INTEGRATION.join('|')}`);
  }
}
