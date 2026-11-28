// packages/contracts/src/constitution/rule.test.ts
//
// Offline contract tests for EngineeringRule and Baseline (ADR-0023).

import { describe, expect, it } from 'vitest';
import {
  BaselineSchema,
  EngineeringRuleSchema,
  isAtLeastAsStrict,
  modeFailsGate,
} from './rule.js';

const SHA = 'abc1234';
const FP = 'a'.repeat(64);

function rule(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    id: 'ARCH-CORE-001',
    title: 'core imports only contracts',
    statement: 'packages/core may import only @agentic-sdlc-kit/contracts.',
    rationale: 'ADR-0004 runtime-independent core.',
    scope: { paths: ['packages/core/src/**'] },
    status: 'active',
    mode: 'blocking',
    check: { kind: 'import-boundary', from: 'packages/core', allow: ['@agentic-sdlc-kit/contracts'] },
    source: 'human',
    confidence: 1,
    owner: 'architecture',
    ...overrides,
  };
}

function baseline(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    capturedAt: '2026-11-28T00:00:00.000Z',
    revision: SHA,
    entries: [{ ruleId: 'ARCH-CORE-001', path: 'a.ts', fingerprint: FP }],
    ...overrides,
  };
}

describe('EngineeringRuleSchema', () => {
  it('accepts a blocking import-boundary rule and applies defaults', () => {
    const parsed = EngineeringRuleSchema.parse(rule());
    expect(parsed.evidence).toEqual([]);
    expect(parsed.supersedes).toEqual([]);
    expect(parsed.scope.exclude).toEqual([]);
  });

  it('rejects blocking with a guidance-only check', () => {
    const res = EngineeringRuleSchema.safeParse(rule({ check: { kind: 'guidance-only' } }));
    expect(res.success).toBe(false);
  });

  it('does not carry approval metadata: ratifiedIn is not part of the contract', () => {
    const parsed = EngineeringRuleSchema.parse(rule({ ratifiedIn: 'abc1234' }));
    expect('ratifiedIn' in parsed).toBe(false);
  });

  it('accepts guidance-only in shadow mode', () => {
    const res = EngineeringRuleSchema.safeParse(
      rule({ check: { kind: 'guidance-only' }, mode: 'shadow', status: 'proposed' }),
    );
    expect(res.success).toBe(true);
  });

  it('allows advisory and blocking for an active rule without any approval field', () => {
    expect(EngineeringRuleSchema.safeParse(rule({ mode: 'advisory' })).success).toBe(true);
    expect(EngineeringRuleSchema.safeParse(rule({ mode: 'blocking' })).success).toBe(true);
  });

  it.each(['advisory', 'blocking'])('rejects a proposed rule in %s mode', (mode) => {
    expect(EngineeringRuleSchema.safeParse(rule({ status: 'proposed', mode })).success).toBe(false);
  });

  it.each(['deprecated', 'retired'])('rejects a %s rule in blocking mode', (status) => {
    expect(EngineeringRuleSchema.safeParse(rule({ status })).success).toBe(false);
  });

  it.each(['deprecated', 'retired'])('accepts a %s rule only in off mode', (status) => {
    const ok = rule({ status, mode: 'off' });
    expect(EngineeringRuleSchema.safeParse(ok).success).toBe(true);
    for (const mode of ['shadow', 'advisory'] as const) {
      expect(EngineeringRuleSchema.safeParse(rule({ status, mode })).success).toBe(false);
    }
  });

  it('rejects self-supersession', () => {
    expect(EngineeringRuleSchema.safeParse(rule({ supersedes: ['ARCH-CORE-001'] })).success).toBe(false);
  });

  it.each(['arch-core-001', 'ARCH-CORE', 'ARCH-CORE-1', 'ARCH--001', '001'])(
    'rejects malformed id %s',
    (id) => {
      expect(EngineeringRuleSchema.safeParse(rule({ id })).success).toBe(false);
    },
  );

  it.each(['RAILS-SERVICE-001', 'SEC-001', 'TS-REACT-HOOKS-012'])('accepts id %s', (id) => {
    expect(EngineeringRuleSchema.safeParse(rule({ id })).success).toBe(true);
  });

  it('rejects empty scope paths', () => {
    expect(EngineeringRuleSchema.safeParse(rule({ scope: { paths: [] } })).success).toBe(false);
  });

  it('rejects out-of-range confidence', () => {
    expect(EngineeringRuleSchema.safeParse(rule({ confidence: 1.1 })).success).toBe(false);
    expect(EngineeringRuleSchema.safeParse(rule({ confidence: -0.1 })).success).toBe(false);
  });

  it('rejects a non-sha evidence revision', () => {
    const bad = rule({ evidence: [{ path: 'a.ts', revision: 'HEAD' }] });
    expect(EngineeringRuleSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects unknown check kinds and unknown modes', () => {
    expect(EngineeringRuleSchema.safeParse(rule({ check: { kind: 'llm-review' } })).success).toBe(false);
    expect(EngineeringRuleSchema.safeParse(rule({ mode: 'strict' })).success).toBe(false);
  });

  it('rejects an unsupported schemaVersion', () => {
    expect(EngineeringRuleSchema.safeParse(rule({ schemaVersion: 2 })).success).toBe(false);
  });

  it('accepts a command check that references a registered commandId', () => {
    const res = EngineeringRuleSchema.safeParse(rule({ check: { kind: 'command', commandId: 'rails-rspec' } }));
    expect(res.success).toBe(true);
  });

  it.each(['bundle exec rspec', 'Rails_RSpec', '../bin/x', '', '/usr/bin/rm'])(
    'rejects command check id %p (must be a kebab-case registered id)',
    (commandId) => {
      const res = EngineeringRuleSchema.safeParse(rule({ check: { kind: 'command', commandId } }));
      expect(res.success).toBe(false);
    },
  );

  it('strips smuggled argv from a command check, so rules cannot carry executables', () => {
    const res = EngineeringRuleSchema.safeParse(
      rule({ check: { kind: 'command', commandId: 'rails-rspec', argv: ['rm', '-rf', '/'] } }),
    );
    expect(res.success).toBe(true);
    expect(res.success && 'argv' in res.data.check).toBe(false);
  });

  it('accepts only registered linter tools', () => {
    const ok = rule({ check: { kind: 'linter', tool: 'rubocop', ruleId: 'Style/Foo' } });
    expect(EngineeringRuleSchema.safeParse(ok).success).toBe(true);
    const bad = rule({ check: { kind: 'linter', tool: 'curl', ruleId: 'x' } });
    expect(EngineeringRuleSchema.safeParse(bad).success).toBe(false);
  });
});

describe('BaselineSchema', () => {
  it('accepts a valid baseline', () => {
    expect(BaselineSchema.safeParse(baseline()).success).toBe(true);
  });

  it('accepts an empty baseline', () => {
    expect(BaselineSchema.safeParse(baseline({ entries: [] })).success).toBe(true);
  });

  it('rejects a non-sha256 fingerprint', () => {
    const bad = baseline({ entries: [{ ruleId: 'ARCH-CORE-001', path: 'a.ts', fingerprint: 'abc' }] });
    expect(BaselineSchema.safeParse(bad).success).toBe(false);
  });

  it('defaults occurrence count to 1 and rejects non-positive counts', () => {
    const parsed = BaselineSchema.parse(baseline());
    expect(parsed.entries[0]?.count).toBe(1);
    const zero = baseline({ entries: [{ ruleId: 'ARCH-CORE-001', path: 'a.ts', fingerprint: FP, count: 0 }] });
    expect(BaselineSchema.safeParse(zero).success).toBe(false);
  });

  it('rejects duplicate rule+fingerprint entries (use count instead)', () => {
    const entry = { ruleId: 'ARCH-CORE-001', path: 'a.ts', fingerprint: FP };
    expect(BaselineSchema.safeParse(baseline({ entries: [entry, entry] })).success).toBe(false);
  });

  it('allows one fingerprint under different rules', () => {
    const entries = [
      { ruleId: 'ARCH-CORE-001', path: 'a.ts', fingerprint: FP },
      { ruleId: 'ARCH-CLI-002', path: 'a.ts', fingerprint: FP },
    ];
    expect(BaselineSchema.safeParse(baseline({ entries })).success).toBe(true);
  });

  it('rejects a bad timestamp or revision', () => {
    expect(BaselineSchema.safeParse(baseline({ capturedAt: 'yesterday' })).success).toBe(false);
    expect(BaselineSchema.safeParse(baseline({ revision: 'main' })).success).toBe(false);
  });
});

describe('mode helpers', () => {
  it('only blocking fails the gate', () => {
    expect(modeFailsGate('blocking')).toBe(true);
    for (const m of ['off', 'shadow', 'advisory'] as const) expect(modeFailsGate(m)).toBe(false);
  });

  it('orders modes by strictness so org rules can only be tightened', () => {
    expect(isAtLeastAsStrict('blocking', 'advisory')).toBe(true);
    expect(isAtLeastAsStrict('advisory', 'advisory')).toBe(true);
    expect(isAtLeastAsStrict('shadow', 'blocking')).toBe(false);
    expect(isAtLeastAsStrict('off', 'shadow')).toBe(false);
  });
});
