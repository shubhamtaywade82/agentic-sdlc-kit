// packages/contracts/src/control-plane/tdd-gate-vocabulary.test.ts
//
// The host TDD write-gate vocabulary (gate phases, gate events and the
// transition result) is published on a dependency-free subpath,
// @agentic-sdlc-kit/contracts/tdd-gate, so the gate can be bundled into an
// installed hook (agentic-mods tdd-conductor) without zod or the rest of the
// contracts root. These tests pin that the subpath is the single definition
// (the root re-exports it, nothing is copied) and that it has no runtime
// imports.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as root from '../index.js';
import * as vocabulary from './tdd-gate-vocabulary.js';

const RUNTIME_EXPORTS = ['TDD_GATE_EVENTS', 'TDD_GATE_PHASES', 'TDD_WRITE_VERDICTS'] as const;

describe('TDD gate vocabulary subpath', () => {
  it('exports exactly the gate vocabulary at runtime', () => {
    expect(Object.keys(vocabulary).sort()).toEqual([...RUNTIME_EXPORTS]);
  });

  it('defines the gate phases in cycle order', () => {
    expect(vocabulary.TDD_GATE_PHASES).toEqual(['idle', 'red', 'green', 'refactor', 'complete']);
  });

  it('defines the gate events a host reports', () => {
    expect(vocabulary.TDD_GATE_EVENTS).toEqual([
      'red-verified',
      'red-rejected',
      'green-verified',
      'green-rejected',
      'refactor',
      'complete',
      'exception',
    ]);
  });

  it('defines the write verdicts, of which only deny refuses (ADR-0052)', () => {
    expect(vocabulary.TDD_WRITE_VERDICTS).toEqual(['allow', 'advise', 'deny']);
  });

  it('names the same strictness modes as the autonomy vocabulary', () => {
    type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
    const same: Same<root.TddWriteStrictness, root.StrictnessMode> = true;
    expect(same).toBe(true);
    const modes: readonly root.TddWriteStrictness[] = root.STRICTNESS_MODES;
    expect(modes).toEqual(['advisory', 'enforced', 'lockdown']);
  });

  it('is the same definition the contracts root exports (no second copy)', () => {
    for (const name of RUNTIME_EXPORTS) {
      expect(root[name]).toBe(vocabulary[name]);
    }
  });

  it('has no runtime imports, so it never loads zod or another module', () => {
    const source = readFileSync(new URL('./tdd-gate-vocabulary.ts', import.meta.url), 'utf8');
    const statements = source.match(/^(?:import|export)\b[^;]*?\bfrom\s+['"][^'"]+['"]/gms) ?? [];
    const runtime = statements.filter((s) => !/^(?:import|export)\s+type\b/.test(s));
    expect(runtime).toEqual([]);
  });
});
