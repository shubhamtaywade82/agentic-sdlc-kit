import { describe, expect, it } from 'vitest';
import { EngineeringRuleSchema } from './rule.js';

const base = {
  schemaVersion: 1,
  id: 'ONB-AGENT-001',
  title: 't',
  statement: 's',
  rationale: 'r',
  scope: { paths: ['**/*'] },
  status: 'proposed',
  mode: 'off',
  check: { kind: 'guidance-only' },
  source: 'declared',
  confidence: 1,
  owner: 'unassigned',
};

describe('EngineeringRule origin (provenance)', () => {
  it('accepts an origin naming the candidate and its source', () => {
    const res = EngineeringRuleSchema.safeParse({
      ...base,
      origin: { candidateId: 'declared:agent-instruction:AGENTS.md#abc', path: 'AGENTS.md', line: 4 },
    });
    expect(res.success).toBe(true);
    if (res.success) expect(res.data.origin?.line).toBe(4);
  });

  it('origin is optional', () => {
    expect(EngineeringRuleSchema.safeParse(base).success).toBe(true);
  });

  it('rejects an origin without a candidate id', () => {
    expect(EngineeringRuleSchema.safeParse({ ...base, origin: { path: 'AGENTS.md' } }).success).toBe(false);
  });
});
