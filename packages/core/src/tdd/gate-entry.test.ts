// packages/core/src/tdd/gate-entry.test.ts
//
// @agentic-sdlc-kit/core/tdd-gate is the lightweight entry point for the host
// TDD write gate: an installed hook (agentic-mods tdd-conductor) bundles it
// without the rest of core or the zod-based contracts root. It must be the same
// gate as the core root export, not a copy, and its runtime import graph must
// stay inside the gate module.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as core from '../index.js';
import * as implementation from './host-gate.js';
import * as light from './gate-entry.js';

const GATE = [
  'isTestPath',
  'nextTddGatePhase',
  'productionWriteAllowed',
  'tddWriteVerdict',
] as const;

/** Specifiers of value (non-type) imports and re-exports in a source file. */
function runtimeImports(file: string): string[] {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const statements = source.match(/^(?:import|export)\b[^;]*?\bfrom\s+['"][^'"]+['"]/gms) ?? [];
  return statements
    .filter((s) => !/^(?:import|export)\s+type\b/.test(s))
    .map((s) => /['"]([^'"]+)['"]$/.exec(s)?.[1] ?? '');
}

describe('lightweight TDD gate entry', () => {
  it('exports only the gate functions', () => {
    expect(Object.keys(light).sort()).toEqual([...GATE]);
  });

  it('is the same gate as the implementation and the core root export', () => {
    for (const name of GATE) {
      expect(light[name]).toBe(implementation[name]);
      expect(light[name]).toBe(core[name]);
    }
  });
});

describe('lightweight TDD gate runtime import graph', () => {
  it('the entry loads only the gate module', () => {
    expect(runtimeImports('./gate-entry.ts')).toEqual(['./host-gate.js']);
  });

  it('the gate loads only the dependency-free contracts vocabulary', () => {
    expect(runtimeImports('./host-gate.ts')).toEqual(['@agentic-sdlc-kit/contracts/tdd-gate']);
  });
});
