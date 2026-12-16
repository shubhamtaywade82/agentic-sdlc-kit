// packages/contracts/src/control-plane/evidence-vocabulary.test.ts
//
// The host evidence-gate vocabulary (verdict order, check record/status and
// strength freshness shapes) is published on a dependency-free subpath,
// @agentic-sdlc-kit/contracts/evidence, so the evidence engine can be bundled
// into an installed hook (agentic-mods evidence-gate) without zod or the rest
// of the contracts root. These tests pin that the subpath is the single
// definition (the root re-exports it, nothing is copied) and that it has no
// runtime imports.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as root from '../index.js';
import * as vocabulary from './evidence-vocabulary.js';

const RUNTIME_EXPORTS = ['EVIDENCE_VERDICTS'] as const;

describe('evidence vocabulary subpath', () => {
  it('exports exactly the evidence vocabulary at runtime', () => {
    expect(Object.keys(vocabulary).sort()).toEqual([...RUNTIME_EXPORTS]);
  });

  it('defines the four evidence verdicts', () => {
    expect(vocabulary.EVIDENCE_VERDICTS).toEqual(['PASS', 'FAIL', 'STALE', 'UNKNOWN']);
  });

  it('is the same definition the contracts root exports (no second copy)', () => {
    for (const name of RUNTIME_EXPORTS) {
      expect(root[name]).toBe(vocabulary[name]);
    }
  });

  it('has no runtime imports, so it never loads zod or another module', () => {
    const source = readFileSync(new URL('./evidence-vocabulary.ts', import.meta.url), 'utf8');
    const statements = source.match(/^(?:import|export)\b[^;]*?\bfrom\s+['"][^'"]+['"]/gms) ?? [];
    const runtime = statements.filter((s) => !/^(?:import|export)\s+type\b/.test(s));
    expect(runtime).toEqual([]);
  });
});
