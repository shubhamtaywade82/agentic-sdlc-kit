// The NEMESIS specification is pinned by digest so every repository can
// reference the same authoritative text (ADR-0046 §1). This test makes a
// silent edit or a truncated copy fail in CI.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SPEC = `${ROOT}docs/architecture/NEMESIS_SPEC.md`;
const ADR = `${ROOT}docs/adr/ADR-0046-nemesis-control-plane-conformance.md`;
const EXPECTED_SHA256 = 'a6fbf11e7dfe681a11b9559a8418144eae34e52be510541c7cc65893bc665595';

describe('NEMESIS v1.0.0 canonical spec', () => {
  it('ships the canonical specification', () => {
    expect(existsSync(SPEC)).toBe(true);
    if (!existsSync(SPEC)) return;
    const digest = createHash('sha256').update(readFileSync(SPEC)).digest('hex');
    expect(digest).toBe(EXPECTED_SHA256);
  });

  it('ships the conformance ADR beside it', () => {
    expect(existsSync(ADR)).toBe(true);
  });
});
