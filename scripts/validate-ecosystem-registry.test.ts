// scripts/validate-ecosystem-registry.test.ts
//
// Tooling tests for the ecosystem registry validator (ADR-ECO-005): fixture
// registries exercise every failure rule, and the committed registry must
// itself validate. Run via `node --import tsx --test` in test:tooling.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadRegistry,
  validateRegistry,
} from './validate-ecosystem-registry.js';

const baseRepo = {
  name: 'example',
  role: 'domain-sdk',
  ownership: 'canonical',
  repository: 'shubhamtaywade82/example',
  distributions: [{ type: 'npm' }],
  consumers: [],
  dependencies: [],
  releaseAuthority: 'self',
  releaseAuthorityStatus: 'verified',
  adoptionStatus: 'not-adopted',
  audit: true,
  visibility: 'public',
  archived: false,
  integrationStatus: 'verified',
  evidence: ['https://github.com/shubhamtaywade82/example'],
  confidence: 'medium',
  notes: 'fixture',
};

function registryWith(...repos: unknown[]): unknown {
  return {
    schemaVersion: 1,
    updated: '2026-12-05',
    inventoryEvidence: {
      scanDate: '2026-12-05',
      coverage: 'fixture coverage statement',
      evidenceSource: 'fixture test',
      confidence: 'high',
    },
    repositories: repos,
  };
}

describe('validateRegistry — structure', () => {
  test('accepts a minimal valid registry', () => {
    const result = validateRegistry(registryWith(baseRepo));
    assert.equal(result.ok, true, JSON.stringify(result.errors));
  });

  test('rejects a missing top-level key', () => {
    const broken = registryWith(baseRepo) as Record<string, unknown>;
    delete broken['updated'];
    assert.equal(validateRegistry(broken).ok, false);
  });

  test('rejects a bad schemaVersion and inventory confidence', () => {
    assert.equal(validateRegistry({ ...registryWith(baseRepo), schemaVersion: 2 }).ok, false);
    const badInv = registryWith(baseRepo) as { inventoryEvidence: Record<string, unknown> };
    badInv.inventoryEvidence = { ...badInv.inventoryEvidence, confidence: 'certain' };
    assert.equal(validateRegistry(badInv).ok, false);
  });

  test('rejects a record missing a required key', () => {
    const { audit: _drop, ...rest } = baseRepo;
    void _drop;
    assert.equal(validateRegistry(registryWith(rest)).ok, false);
  });

  test('rejects an unknown ownership, adoptionStatus or distribution type', () => {
    assert.equal(validateRegistry(registryWith({ ...baseRepo, ownership: 'supreme' })).ok, false);
    assert.equal(validateRegistry(registryWith({ ...baseRepo, adoptionStatus: 'beloved' })).ok, false);
    assert.equal(
      validateRegistry(registryWith({ ...baseRepo, distributions: [{ type: 'app-store' }] })).ok,
      false,
    );
  });

  test('rejects audited repositories without evidence', () => {
    assert.equal(validateRegistry(registryWith({ ...baseRepo, evidence: [] })).ok, false);
  });
});

describe('validateRegistry — semantics', () => {
  test('rejects duplicate names and repository slugs', () => {
    assert.equal(validateRegistry(registryWith(baseRepo, { ...baseRepo })).ok, false);
    assert.equal(
      validateRegistry(
        registryWith(baseRepo, { ...baseRepo, name: 'other', repository: 'shubhamtaywade82/example' }),
      ).ok,
      false,
    );
  });

  test('rejects two canonical owners for the same shared capability', () => {
    const second = {
      ...baseRepo,
      name: 'second-example',
      repository: 'shubhamtaywade82/second-example',
      capability: 'domain-sdk',
    };
    assert.equal(validateRegistry(registryWith({ ...baseRepo, capability: 'domain-sdk' }, second)).ok, false);
  });

  test('allows many repositories to share a per-repository role without capability', () => {
    const result = validateRegistry(
      registryWith(baseRepo, {
        ...baseRepo,
        name: 'other-sdk',
        repository: 'shubhamtaywade82/other-sdk',
      }),
    );
    assert.equal(result.ok, true, JSON.stringify(result.errors));
  });

  test('rejects unregistered consumer and dependency references', () => {
    assert.equal(validateRegistry(registryWith({ ...baseRepo, consumers: ['ghost'] } as typeof baseRepo)).ok, false);
    assert.equal(
      validateRegistry(registryWith({ ...baseRepo, dependencies: [{ name: 'ghost', integrationStatus: 'verified' }] } as typeof baseRepo)).ok,
      false,
    );
  });

  test('rejects an adjacent repository claiming verified integration', () => {
    assert.equal(
      validateRegistry(
        registryWith({
          ...baseRepo,
          name: 'bridge',
          role: 'adjacent-bridge',
          ownership: 'adjacent',
          repository: 'shubhamtaywade82/bridge',
          integrationStatus: 'verified',
        }),
      ).ok,
      false,
    );
  });

  test('rejects a github-action distribution without a path', () => {
    assert.equal(
      validateRegistry(registryWith({ ...baseRepo, distributions: [{ type: 'github-action' }] })).ok,
      false,
    );
  });
});

describe('committed registry', () => {
  test('ecosystem/registry.json validates', async () => {
    const registry = await loadRegistry();
    const result = validateRegistry(registry);
    assert.deepEqual(result.errors, []);
    assert.equal(result.ok, true);
    assert.ok(registry.repositories.length >= 22, 'expected the evidence-linked inventory');
  });
});
