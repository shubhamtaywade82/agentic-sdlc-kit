// packages/core/src/evidence/light-entry.test.ts
//
// @agentic-sdlc-kit/core/evidence is the lightweight entry point for the Kit's
// evidence verdict engine: an installed hook (agentic-mods evidence-gate)
// bundles it without the rest of core or the zod-based contracts root. It must
// be the same functions as the core root export, not a copy, and its runtime
// import graph must stay inside the evidence modules and the dependency-free
// contracts vocabulary.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as core from '../index.js';
import * as checks from './checks.js';
import * as strength from './strength.js';
import * as light from './entry.js';

const EVIDENCE = [
  'evaluateEvidenceChecks',
  'evaluateStrengthFreshness',
  'overallEvidenceVerdict',
  'parseStrengthVerdict',
  'worstEvidenceVerdict',
] as const;

/** Specifiers of value (non-type) imports and re-exports in a source file. */
function runtimeImports(file: string): string[] {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const statements = source.match(/^(?:import|export)\b[^;]*?\bfrom\s+['"][^'"]+['"]/gms) ?? [];
  return statements
    .filter((s) => !/^(?:import|export)\s+type\b/.test(s))
    .map((s) => /['"]([^'"]+)['"]$/.exec(s)?.[1] ?? '');
}

describe('lightweight evidence entry', () => {
  it('exports only the evidence verdict functions', () => {
    expect(Object.keys(light).sort()).toEqual([...EVIDENCE]);
  });

  it('is the same functions as the implementation and the core root export', () => {
    expect(light.evaluateEvidenceChecks).toBe(checks.evaluateEvidenceChecks);
    expect(light.overallEvidenceVerdict).toBe(checks.overallEvidenceVerdict);
    expect(light.worstEvidenceVerdict).toBe(checks.worstEvidenceVerdict);
    expect(light.parseStrengthVerdict).toBe(strength.parseStrengthVerdict);
    expect(light.evaluateStrengthFreshness).toBe(strength.evaluateStrengthFreshness);
    for (const name of EVIDENCE) {
      expect(light[name]).toBe(core[name]);
    }
  });

  it('is published on the ./evidence subpath next to the other entries', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { exports: Record<string, { types: string; import: string }> };
    expect(Object.keys(manifest.exports)).toEqual(['.', './autonomy', './tdd-gate', './evidence']);
    expect(manifest.exports['./evidence']).toEqual({
      types: './dist/evidence/entry.d.ts',
      import: './dist/evidence/entry.js',
    });
  });
});

describe('lightweight evidence runtime import graph', () => {
  it('the entry loads only the evidence modules', () => {
    expect(runtimeImports('./entry.ts')).toEqual(['./checks.js', './strength.js']);
  });

  it('the evidence modules have no runtime imports', () => {
    expect(runtimeImports('./checks.ts')).toEqual([]);
    expect(runtimeImports('./strength.ts')).toEqual([]);
  });
});
