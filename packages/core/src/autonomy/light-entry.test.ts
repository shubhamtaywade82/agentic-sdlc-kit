// packages/core/src/autonomy/light-entry.test.ts
//
// @agentic-sdlc-kit/core/autonomy is the lightweight entry point for the Kit's
// autonomy policy engine: an installed hook (agentic-mods) bundles it without
// the rest of core or the zod-based contracts root. It must be the same engine
// as the core root export, not a copy, and its runtime import graph must stay
// inside the engine and the dependency-free contracts vocabulary.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { AutonomyContext, AutonomyOperation } from '@agentic-sdlc-kit/contracts';
import * as core from '../index.js';
import { decideOperation as implementation } from './decide.js';
import * as light from './entry.js';

const enforced: AutonomyContext = { strictness: 'enforced', ceiling: 'R4' };

/** Specifiers of value (non-type) imports and re-exports in a source file. */
function runtimeImports(file: string): string[] {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const statements = source.match(/^(?:import|export)\b[^;]*?\bfrom\s+['"][^'"]+['"]/gms) ?? [];
  return statements
    .filter((s) => !/^(?:import|export)\s+type\b/.test(s))
    .map((s) => /['"]([^'"]+)['"]$/.exec(s)?.[1] ?? '');
}

describe('lightweight autonomy entry', () => {
  it('exports only decideOperation', () => {
    expect(Object.keys(light)).toEqual(['decideOperation']);
  });

  it('is the same engine as the core root export and the implementation', () => {
    expect(light.decideOperation).toBe(implementation);
    expect(light.decideOperation).toBe(core.decideOperation);
  });

  it('decides and fails closed like the engine', () => {
    const forcePush: AutonomyOperation = {
      kind: 'push',
      forcePushToProtectedBranch: true,
      evidenceFresh: true,
    };
    expect(light.decideOperation(forcePush, enforced).ruleIds).toEqual(['POL-01']);
    const unknown = { kind: 'teleport' } as unknown as AutonomyOperation;
    const decision = light.decideOperation(unknown, enforced);
    expect(decision.verdict).toBe('DENY');
    expect(decision.ruleIds).toEqual(['POL-10']);
  });

  it('applies the never-downgradable set from the shared vocabulary in advisory mode', () => {
    const guardFailed: AutonomyOperation = { kind: 'read', guardFailed: true };
    const advisory: AutonomyContext = { strictness: 'advisory', ceiling: 'R4' };
    expect(light.decideOperation(guardFailed, advisory).verdict).toBe('DENY');
  });
});

describe('lightweight entry runtime import graph', () => {
  it('the entry loads only the engine', () => {
    expect(runtimeImports('./entry.ts')).toEqual(['./decide.js']);
  });

  it('the engine loads only the dependency-free contracts vocabulary', () => {
    expect(runtimeImports('./decide.ts')).toEqual(['@agentic-sdlc-kit/contracts/autonomy']);
  });
});
