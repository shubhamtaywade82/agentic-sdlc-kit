// packages/core/src/autonomy/public-api.test.ts
//
// The autonomy policy engine is the Kit's authoritative decision for host
// operations (SPEC §12.2). Consumers such as agentic-mods call it through the
// core package root, never a deep path, and take its contract types from
// @agentic-sdlc-kit/contracts. These tests pin that public boundary:
//
//   - decideOperation is exported from the core root barrel, and it is the
//     same function as the implementation (no wrapper, no second copy);
//   - the rule internals (classifyOperation, evaluateRules) stay private;
//   - core does not re-export the autonomy contracts: they belong to
//     @agentic-sdlc-kit/contracts, the single owner of the types and schema;
//   - the package exposes its root, the lightweight ./autonomy entry
//     (light-entry.test.ts) and the lightweight ./tdd-gate entry
//     (tdd/gate-entry.test.ts) and nothing else, so no deep import path can
//     reach the internals.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as contracts from '@agentic-sdlc-kit/contracts';
import type { AutonomyContext, AutonomyOperation } from '@agentic-sdlc-kit/contracts';
import * as core from '../index.js';
import { decideOperation as implementation } from './decide.js';

const enforced: AutonomyContext = { strictness: 'enforced', ceiling: 'R4' };

describe('core root exports the autonomy policy engine', () => {
  it('exports decideOperation as the implementation itself', () => {
    expect(typeof core.decideOperation).toBe('function');
    expect(core.decideOperation).toBe(implementation);
  });

  it('decides through the root export like the engine does', () => {
    const forcePush: AutonomyOperation = {
      kind: 'push',
      forcePushToProtectedBranch: true,
      evidenceFresh: true,
    };
    const decision = core.decideOperation(forcePush, enforced);
    expect(decision.verdict).toBe('DENY');
    expect(decision.ruleIds).toEqual(['POL-01']);
    expect(decision).toEqual(implementation(forcePush, enforced));
  });

  it('fails closed on an unknown operation kind through the root export', () => {
    const unknown = { kind: 'teleport' } as unknown as AutonomyOperation;
    const decision = core.decideOperation(unknown, enforced);
    expect(decision.verdict).toBe('DENY');
    expect(decision.ruleIds).toEqual(['POL-10']);
  });

  it('keeps the rule internals private', () => {
    expect(Object.keys(core)).not.toContain('classifyOperation');
    expect(Object.keys(core)).not.toContain('evaluateRules');
  });
});

describe('the autonomy contracts belong to @agentic-sdlc-kit/contracts', () => {
  it('exports the autonomy schema and vocabularies from the contracts root', () => {
    expect(contracts.AutonomyOperationSchema).toBeDefined();
    expect(contracts.AUTONOMY_OPERATION_KINDS).toContain('push');
    expect(contracts.AUTONOMY_VERDICTS).toEqual(['ALLOW', 'ASK', 'DENY']);
    expect(contracts.NEVER_DOWNGRADABLE).toEqual(['POL-08', 'POL-09', 'POL-10']);
  });

  it('does not re-export the autonomy contracts from core', () => {
    for (const name of [
      'AutonomyOperationSchema',
      'AUTONOMY_OPERATION_KINDS',
      'AUTONOMY_VERDICTS',
      'NEVER_DOWNGRADABLE',
      'STRICTNESS_MODES',
      'POLICY_RULE_IDS',
    ]) {
      expect(Object.keys(core)).not.toContain(name);
    }
  });

  it('accepts an operation the contracts schema validated', () => {
    const op = contracts.AutonomyOperationSchema.parse({
      kind: 'write',
      withinContractPaths: true,
    });
    expect(core.decideOperation(op, enforced).verdict).toBe('ALLOW');
  });
});

describe('core package exports map', () => {
  it('exposes the root and the lightweight autonomy, TDD gate and evidence entries only', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as {
      exports: Record<string, unknown>;
    };
    expect(Object.keys(manifest.exports)).toEqual(['.', './autonomy', './tdd-gate', './evidence']);
    expect(manifest.exports['./autonomy']).toEqual({
      types: './dist/autonomy/entry.d.ts',
      import: './dist/autonomy/entry.js',
    });
    expect(manifest.exports['./tdd-gate']).toEqual({
      types: './dist/tdd/gate-entry.d.ts',
      import: './dist/tdd/gate-entry.js',
    });
    expect(manifest.exports['./evidence']).toEqual({
      types: './dist/evidence/entry.d.ts',
      import: './dist/evidence/entry.js',
    });
  });
});
