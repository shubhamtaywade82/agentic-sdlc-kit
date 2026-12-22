// packages/contracts/src/control-plane/autonomy-vocabulary.test.ts
//
// The autonomy vocabulary (operation kinds, verdicts, strictness modes, rule ids
// and the never-downgradable set) is published on a dependency-free subpath,
// @agentic-sdlc-kit/contracts/autonomy, so the policy engine can be loaded into
// an installed hook without pulling zod or the rest of the contracts root.
// These tests pin that the subpath is the single definition (the root and the
// schema reuse it, nothing is copied) and that it has no runtime imports.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as root from '../index.js';
import * as vocabulary from './autonomy-vocabulary.js';

const RUNTIME_EXPORTS = [
  'AUTONOMY_CEILINGS',
  'AUTONOMY_CEILING_TO_RISK_BAND',
  'AUTONOMY_OPERATION_KINDS',
  'AUTONOMY_VERDICTS',
  'NEVER_DOWNGRADABLE',
  'POLICY_RULE_IDS',
  'STRICTNESS_MODES',
  'autonomyCeilingToRiskBand',
] as const;

describe('autonomy vocabulary subpath', () => {
  it('exports exactly the autonomy vocabulary at runtime', () => {
    expect(Object.keys(vocabulary).sort()).toEqual([...RUNTIME_EXPORTS]);
  });

  it('is the same definition the contracts root exports (no second copy)', () => {
    for (const name of RUNTIME_EXPORTS) {
      expect(root[name]).toBe(vocabulary[name]);
    }
  });

  it('is the vocabulary the operation schema validates against', () => {
    expect(root.AutonomyOperationSchema.shape.kind.options).toEqual([
      ...vocabulary.AUTONOMY_OPERATION_KINDS,
    ]);
  });

  it('keeps the never-downgradable set unchanged', () => {
    expect(vocabulary.NEVER_DOWNGRADABLE).toEqual(['POL-08', 'POL-09', 'POL-10']);
  });

  it('has no runtime imports, so it never loads zod or another module', () => {
    const source = readFileSync(new URL('./autonomy-vocabulary.ts', import.meta.url), 'utf8');
    const statements = source.match(/^(?:import|export)\b[^;]*?\bfrom\s+['"][^'"]+['"]/gms) ?? [];
    const runtime = statements.filter((s) => !/^(?:import|export)\s+type\b/.test(s));
    expect(runtime).toEqual([]);
  });
});

describe('contracts package exports map', () => {
  it('publishes the vocabularies on the ./autonomy, ./tdd-gate and ./evidence subpaths next to the root', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { exports: Record<string, { types: string; import: string }> };
    expect(Object.keys(manifest.exports)).toEqual(['.', './autonomy', './tdd-gate', './evidence']);
    expect(manifest.exports['./autonomy']).toEqual({
      types: './dist/control-plane/autonomy-vocabulary.d.ts',
      import: './dist/control-plane/autonomy-vocabulary.js',
    });
    expect(manifest.exports['./tdd-gate']).toEqual({
      types: './dist/control-plane/tdd-gate-vocabulary.d.ts',
      import: './dist/control-plane/tdd-gate-vocabulary.js',
    });
    expect(manifest.exports['./evidence']).toEqual({
      types: './dist/control-plane/evidence-vocabulary.d.ts',
      import: './dist/control-plane/evidence-vocabulary.js',
    });
  });
});
