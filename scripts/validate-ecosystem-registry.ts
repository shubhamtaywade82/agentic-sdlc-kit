// scripts/validate-ecosystem-registry.ts
//
// Validates ecosystem/registry.json against the ecosystem registry contract
// (ADR-ECO-005). The same rules are expressed as a JSON Schema in
// ecosystem/registry.schema.json for external tooling; this validator keeps
// the repo free of a JSON-Schema runtime by hand-rolling the structure checks
// plus semantic checks the schema cannot express:
//
//   1. names and repository slugs are unique
//   2. consumers, dependencies and releaseAuthority reference registered names
//   3. every canonical role has exactly one canonical owner
//   4. audited repositories carry at least one evidence link
//   5. adjacent repositories never claim a verified integration
//   6. inventoryEvidence states its coverage and confidence honestly
//
// Run: tsx scripts/validate-ecosystem-registry.ts
// Exit codes: 0 valid, 1 invalid (errors printed to stderr).

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface EcosystemRegistry {
  schemaVersion: number;
  updated: string;
  inventoryEvidence: {
    scanDate: string;
    coverage: string;
    evidenceSource: string;
    publicRepositoriesSeen?: number;
    privateRepositoriesSeen?: number;
    confidence: string;
  };
  repositories: RepositoryRecord[];
}

export interface RepositoryRecord {
  name: string;
  role: string;
  ownership: string;
  repository: string;
  summary?: string;
  distributions: DistributionRecord[];
  consumers: string[];
  dependencies: DependencyRecord[];
  releaseAuthority: string;
  releaseAuthorityStatus?: string;
  adoptionStatus: string;
  audit: boolean;
  visibility: string;
  archived: boolean;
  integrationStatus: string;
  evidence: string[];
  confidence: string;
  notes?: string;
}

interface DistributionRecord {
  type: string;
  name?: string;
  path?: string;
  workspace?: string;
  publicPackages?: string[];
}

interface DependencyRecord {
  name: string;
  integrationStatus: string;
  requirement?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

const ALLOWED_OWNERSHIP = ['canonical', 'contributor', 'adjacent'];
const ALLOWED_ADOPTION = [
  'adopted',
  'dogfood',
  'partially-adopted',
  'not-adopted',
  'blocked',
  'archived',
  'not-applicable',
];
const ALLOWED_INTEGRATION = ['verified', 'planned', 'unverified', 'not-applicable'];
const ALLOWED_RELEASE_AUTHORITY = ['self', 'npm-release-kit'];
const ALLOWED_CONFIDENCE = ['high', 'medium', 'low'];
const ALLOWED_DISTRIBUTION_TYPES = [
  'npm',
  'gem',
  'github-action',
  'reusable-workflow',
  'skill-pack',
  'marketplace-plugin',
  'github-release',
];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NAME_RE = /^[a-z][a-z0-9-]*$/;
const SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const PACKAGE_RE = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

/** Loads and parses the registry from disk. */
export async function loadRegistry(
  rel = 'ecosystem/registry.json',
): Promise<EcosystemRegistry> {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const raw = await readFile(path.join(root, rel), 'utf8');
  return JSON.parse(raw) as EcosystemRegistry;
}

function isString(v: unknown): v is string {
  return typeof v === 'string';
}

/** Closed-enum membership. A non-string never matches: String() coercion would admit ["high"]. */
function oneOf(allowed: readonly string[], v: unknown): boolean {
  return isString(v) && allowed.includes(v);
}

/**
 * Structural + semantic validation of a parsed registry. Returns every rule
 * violation; an empty error list means the registry is valid.
 */
export function validateRegistry(input: unknown): ValidationResult {
  const errors: string[] = [];
  const fail = (msg: string): void => {
    errors.push(msg);
  };

  if (typeof input !== 'object' || input === null) {
    return { ok: false, errors: ['registry: expected a JSON object'] };
  }
  const reg = input as Record<string, unknown>;

  // Top level -------------------------------------------------------------
  const missingTop = ['schemaVersion', 'updated', 'inventoryEvidence', 'repositories'].filter(
    (k) => !(k in reg),
  );
  for (const key of missingTop) fail(`registry: missing required key "${key}"`);
  if (reg.schemaVersion !== 1) fail(`registry.schemaVersion: expected 1, got ${String(reg.schemaVersion)}`);
  if (!isString(reg.updated) || !DATE_RE.test(reg.updated)) fail('registry.updated: expected an ISO date (YYYY-MM-DD)');

  const inv = reg.inventoryEvidence as Record<string, unknown> | undefined;
  if (typeof inv !== 'object' || inv === null) {
    fail('inventoryEvidence: expected an object with scanDate, coverage, evidenceSource, confidence');
  } else {
    for (const key of ['scanDate', 'coverage', 'evidenceSource', 'confidence']) {
      if (!(key in inv)) fail(`inventoryEvidence.${key}: missing`);
    }
    if (!isString(inv.scanDate) || !DATE_RE.test(inv.scanDate)) fail('inventoryEvidence.scanDate: expected an ISO date');
    if (!isString(inv.coverage) || inv.coverage.length === 0) fail('inventoryEvidence.coverage: must not be empty');
    if (!isString(inv.evidenceSource) || inv.evidenceSource.length === 0) {
      fail('inventoryEvidence.evidenceSource: must not be empty');
    }
    if (!oneOf(ALLOWED_CONFIDENCE, inv.confidence)) {
      fail(`inventoryEvidence.confidence: expected one of ${ALLOWED_CONFIDENCE.join('|')}`);
    }
  }

  const repos = reg.repositories;
  if (!Array.isArray(repos) || repos.length === 0) {
    fail('repositories: expected a non-empty array');
    return { ok: false, errors };
  }

  const names = new Set<string>();
  const slugs = new Set<string>();
  const capabilities = new Map<string, string>(); // capability → owner name
  const repoNames = new Set<string>();

  // Pass 1: per-record structure and uniqueness ---------------------------
  repos.forEach((entry: unknown, i: number) => {
    if (typeof entry !== 'object' || entry === null) {
      fail(`repositories[${i}]: expected an object`);
      return;
    }
    const r = entry as Record<string, unknown>;
    const label = isString(r.name) ? r.name : `repositories[${i}]`;
    repoNames.add(String(r.name));

    const required = [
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
    for (const key of required) if (!(key in r)) fail(`${label}: missing required key "${key}"`);

    if (!isString(r.name) || !NAME_RE.test(r.name)) fail(`${label}: name must be lowercase kebab-case`);
    if (names.has(String(r.name))) fail(`${label}: duplicate name "${String(r.name)}"`);
    names.add(String(r.name));
    if (!isString(r.role) || !NAME_RE.test(String(r.role))) fail(`${label}: role must be lowercase kebab-case`);
    if (r.capability !== undefined && (!isString(r.capability) || !NAME_RE.test(String(r.capability)))) {
      fail(`${label}: capability must be lowercase kebab-case`);
    }
    if (!oneOf(ALLOWED_OWNERSHIP, r.ownership)) {
      fail(`${label}: ownership must be one of ${ALLOWED_OWNERSHIP.join('|')}`);
    }
    if (!isString(r.repository) || !SLUG_RE.test(String(r.repository))) {
      fail(`${label}: repository must be an owner/name slug`);
    } else if (slugs.has(String(r.repository))) {
      fail(`${label}: duplicate repository slug "${String(r.repository)}"`);
    } else {
      slugs.add(String(r.repository));
    }

    if (!Array.isArray(r.distributions)) fail(`${label}: distributions must be an array`);
    else
      (r.distributions as Record<string, unknown>[]).forEach((d, j) => {
        if (!oneOf(ALLOWED_DISTRIBUTION_TYPES, d?.type)) {
          fail(`${label}.distributions[${j}]: type must be one of ${ALLOWED_DISTRIBUTION_TYPES.join('|')}`);
        }
        if (d?.type === 'github-action' && !isString(d?.path)) {
          fail(`${label}.distributions[${j}]: github-action requires a path`);
        }
        for (const pkey of ['name', 'path', 'workspace'] as const) {
          const val = d?.[pkey];
          if (val !== undefined && !isString(val)) fail(`${label}.distributions[${j}]: ${pkey} must be a string`);
        }
        if (Array.isArray(d?.publicPackages)) {
          (d.publicPackages as unknown[]).forEach((p, k) => {
            if (!isString(p) || !PACKAGE_RE.test(p)) {
              fail(`${label}.distributions[${j}].publicPackages[${k}]: invalid npm package name "${String(p)}"`);
            }
          });
        }
      });

    for (const key of ['consumers'] as const) {
      if (!Array.isArray(r[key])) fail(`${label}: ${key} must be an array`);
    }
    if (!Array.isArray(r.dependencies)) fail(`${label}: dependencies must be an array`);
    else
      (r.dependencies as Record<string, unknown>[]).forEach((d, j) => {
        if (!isString(d?.name) || !NAME_RE.test(String(d?.name))) {
          fail(`${label}.dependencies[${j}]: name must be lowercase kebab-case`);
        }
        if (!oneOf(ALLOWED_INTEGRATION, d?.integrationStatus)) {
          fail(`${label}.dependencies[${j}]: integrationStatus must be one of ${ALLOWED_INTEGRATION.join('|')}`);
        }
      });

    if (!oneOf(ALLOWED_RELEASE_AUTHORITY, r.releaseAuthority)) {
      fail(`${label}: releaseAuthority must be one of ${ALLOWED_RELEASE_AUTHORITY.join('|')}`);
    }
    if (r.releaseAuthorityStatus !== undefined && !oneOf(ALLOWED_INTEGRATION, r.releaseAuthorityStatus)) {
      fail(`${label}: releaseAuthorityStatus must be one of ${ALLOWED_INTEGRATION.join('|')}`);
    }
    if (!oneOf(ALLOWED_ADOPTION, r.adoptionStatus)) {
      fail(`${label}: adoptionStatus must be one of ${ALLOWED_ADOPTION.join('|')}`);
    }
    if (typeof r.audit !== 'boolean') fail(`${label}: audit must be a boolean`);
    if (r.visibility !== 'public' && r.visibility !== 'private') fail(`${label}: visibility must be public or private`);
    if (typeof r.archived !== 'boolean') fail(`${label}: archived must be a boolean`);
    if (!oneOf(ALLOWED_INTEGRATION, r.integrationStatus)) {
      fail(`${label}: integrationStatus must be one of ${ALLOWED_INTEGRATION.join('|')}`);
    }
    if (!Array.isArray(r.evidence)) fail(`${label}: evidence must be an array of https URLs`);
    else
      (r.evidence as unknown[]).forEach((u) => {
        if (!isString(u) || !String(u).startsWith('https://')) fail(`${label}: evidence entries must be https URLs`);
      });
    if (r.audit === true && Array.isArray(r.evidence) && r.evidence.length === 0) {
      fail(`${label}: audited repositories must carry at least one evidence link`);
    }
    if (!oneOf(ALLOWED_CONFIDENCE, r.confidence)) {
      fail(`${label}: confidence must be one of ${ALLOWED_CONFIDENCE.join('|')}`);
    }

    // One canonical owner per shared capability (ADR-ECO-001). Per-repository
    // roles (domain SDKs, skill packs) intentionally omit `capability`.
    if (isString(r.capability) && r.ownership === 'canonical') {
      if (capabilities.has(r.capability)) {
        fail(`${label}: capability "${r.capability}" already has a canonical owner (${capabilities.get(r.capability)}); one capability, one owner`);
      } else {
        capabilities.set(r.capability, label);
      }
    }
    if (isString(r.capability) && r.ownership !== 'canonical') {
      fail(`${label}: capability "${r.capability}" is reserved for canonical owners`);
    }

    // Adjacent repositories must never claim a verified integration.
    if (r.ownership === 'adjacent' && r.integrationStatus === 'verified') {
      fail(`${label}: adjacent repositories must not claim verified integration (plan A2)`);
    }
    if (r.archived === true && !String(r.adoptionStatus).startsWith('archived') && String(r.adoptionStatus) !== 'not-applicable') {
      fail(`${label}: archived repositories must use adoptionStatus "archived" or "not-applicable"`);
    }
  });

  // Pass 2: cross-references ----------------------------------------------
  const isRegistered = (v: unknown): boolean => isString(v) && names.has(v);
  repos.forEach((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return;
    const r = entry as Record<string, unknown>;
    const label = String(r.name);

    for (const c of Array.isArray(r.consumers) ? (r.consumers as unknown[]) : []) {
      if (!isRegistered(c)) fail(`${label}: consumer "${String(c)}" is not registered`);
    }
    for (const d of Array.isArray(r.dependencies) ? (r.dependencies as Record<string, unknown>[]) : []) {
      if (!isRegistered(d?.name)) fail(`${label}: dependency "${String(d?.name)}" is not registered`);
    }
    if (r.releaseAuthority !== 'self' && !isRegistered(r.releaseAuthority)) {
      fail(`${label}: releaseAuthority "${String(r.releaseAuthority)}" is not registered`);
    }
  });

  return { ok: errors.length === 0, errors };
}

/** CLI entry. */
export async function main(): Promise<number> {
  let registry: unknown;
  try {
    registry = await loadRegistry();
  } catch (err) {
    console.error(`::error::cannot read ecosystem/registry.json (${String(err)})`);
    return 1;
  }
  const result = validateRegistry(registry);
  if (!result.ok) {
    for (const e of result.errors) console.error(`::error::${e}`);
    console.error(`ecosystem registry: ${result.errors.length} error(s)`);
    return 1;
  }
  const count = (registry as EcosystemRegistry).repositories.length;
  console.log(`ecosystem registry: valid (${count} repositories)`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code));
}
