// packages/core/src/verification/verify.impact.test.ts
//
// SPEC §9.1/§9.2 — verification proportional to impact: the risk band
// decides which ladder rungs run; required checks always survive;
// manual checks stay distinct from automated PASS; the output is a
// schema-valid VerificationPlan.

import { describe, expect, it } from 'vitest';
import { VerificationPlanSchema, type RiskBand } from '@agentic-sdlc-kit/contracts';
import { selectVerification, type SelectableCheck } from './impact-selection.js';

const CHECKS: readonly SelectableCheck[] = [
  { id: 'unit', argv: ['pnpm', 'test:unit'], cwd: '.', category: 'unit' },
  { id: 'lint', argv: ['pnpm', 'lint'], cwd: '.', category: 'lint' },
  { id: 'typecheck', argv: ['pnpm', 'typecheck'], cwd: '.', category: 'typecheck' },
  { id: 'integration', argv: ['pnpm', 'test:integration'], cwd: '.', category: 'integration' },
  { id: 'regression', argv: ['pnpm', 'test:regression'], cwd: '.', category: 'regression' },
  { id: 'full', argv: ['pnpm', 'test'], cwd: '.', category: 'full-suite' },
  { id: 'build', argv: ['pnpm', 'build'], cwd: '.', category: 'build' },
  { id: 'audit', argv: ['pnpm', 'audit'], cwd: '.', category: 'security' },
];

const ids = (plan: { checks: ReadonlyArray<{ id: string }> } | undefined): string[] =>
  (plan?.checks ?? []).map((c) => c.id);

function select(risk: RiskBand, checks: readonly SelectableCheck[] = CHECKS) {
  const r = selectVerification(risk, 'NEM-001', checks);
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

describe('impact-based selection (§9.2 ladder)', () => {
  it('R0 selects the targeted unit check only', () => {
    expect(ids(select('R0'))).toEqual(['unit']);
  });

  it('R1 adds lint and typecheck', () => {
    expect(ids(select('R1'))).toEqual(['unit', 'lint', 'typecheck']);
  });

  it('R2 adds integration and regression', () => {
    expect(ids(select('R2'))).toEqual(['unit', 'lint', 'typecheck', 'integration', 'regression']);
  });

  it('R3 adds the full suite and build', () => {
    expect(ids(select('R3'))).toEqual([
      'unit', 'lint', 'typecheck', 'integration', 'regression', 'full', 'build',
    ]);
  });

  it('R4 adds security and stays cumulative', () => {
    expect(ids(select('R4'))).toEqual([
      'unit', 'lint', 'typecheck', 'integration', 'regression', 'full', 'build', 'audit',
    ]);
  });

  it('required checks survive every band, including R0', () => {
    const required: SelectableCheck = {
      id: 'must-run',
      argv: ['node', 'check.js'],
      cwd: '.',
      category: 'integration',
      required: true,
    };
    for (const risk of ['R0', 'R1', 'R4'] as const) {
      expect(ids(select(risk, [...CHECKS, required]))).toContain('must-run');
    }
  });

  it('unknown categories fail closed into always-run, never dropped', () => {
    const unknown = { id: 'mystery', argv: ['node', 'x.js'], cwd: '.', category: 'teleport' } as never as SelectableCheck;
    expect(ids(select('R0', [unknown]))).toContain('mystery');
  });

  it('manual checks ride along, distinct from automated PASS', () => {
    const manual: SelectableCheck = {
      id: 'deploy-review',
      argv: ['echo', 'manual review'],
      cwd: '.',
      category: 'manual',
    };
    const plan = select('R0', [CHECKS[0]!, manual]);
    const rideAlong = plan.checks.find((c) => c.id === 'deploy-review');
    expect(rideAlong).toBeDefined();
    expect(rideAlong?.required).toBe(false);
    expect(rideAlong?.category).toBe('manual');
  });

  it('produces a schema-valid VerificationPlan', () => {
    const parsed = VerificationPlanSchema.safeParse(select('R2'));
    expect(parsed.success).toBe(true);
  });

  it('carries argv, cwd, relevant paths, and a timeout per check', () => {
    const checks: SelectableCheck[] = [
      { id: 'unit', argv: ['pnpm', 'test:unit'], cwd: 'packages/core', category: 'unit', relevant_paths: ['src/a.ts'], timeout_ms: 5000 },
    ];
    const plan = select('R0', checks);
    const check = plan.checks[0]!;
    expect(check.argv).toEqual(['pnpm', 'test:unit']);
    expect(check.cwd).toBe('packages/core');
    expect(check.relevant_paths).toEqual(['src/a.ts']);
    expect(check.timeout_ms).toBe(5000);
  });
});
