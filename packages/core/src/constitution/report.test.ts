import { describe, expect, it } from 'vitest';
import type { VerificationReport } from '@agentic-sdlc-kit/contracts';
import { applyConstitution } from './report.js';
import type { ConstitutionEvaluation } from './evaluate.js';

const FP = 'd'.repeat(64);

function report(checks: VerificationReport['checks'] = []): VerificationReport {
  const status = checks.length === 0 ? 'blocked' : 'passed';
  return { schemaVersion: 1, runId: 'run-1', status, checks };
}

const passing: ConstitutionEvaluation = {
  rulesDirPresent: true,
  gate: 'passed',
  results: [{ ruleId: 'ARCH-CORE-001', mode: 'blocking', outcome: 'passed', violations: [], baselined: 0 }],
};

const failing: ConstitutionEvaluation = {
  rulesDirPresent: true,
  gate: 'failed',
  results: [
    {
      ruleId: 'ARCH-CORE-001',
      mode: 'blocking',
      outcome: 'violations',
      baselined: 0,
      violations: [{ ruleId: 'ARCH-CORE-001', path: 'a.ts', line: 4, fingerprint: FP, message: 'bad' }],
    },
  ],
};

describe('applyConstitution', () => {
  it('leaves the report untouched when there is no constitution', () => {
    const base = report([{ id: 'test', status: 'passed' }]);
    expect(applyConstitution(base, { ok: true, value: { rulesDirPresent: false, results: [], gate: 'passed' } })).toEqual(base);
  });

  it('adds a passing constitution check and per-rule detail', () => {
    const out = applyConstitution(report([{ id: 'test', status: 'passed' }]), { ok: true, value: passing });
    expect(out.checks.at(-1)).toMatchObject({ id: 'constitution', status: 'passed' });
    expect(out.rules).toEqual(passing.results);
    expect(out.status).toBe('passed');
  });

  it('fails the report on violations, with evidence at path:line', () => {
    const out = applyConstitution(report([{ id: 'test', status: 'passed' }]), { ok: true, value: failing });
    expect(out.status).toBe('failed');
    expect(out.checks.at(-1)?.evidence).toEqual(['a.ts:4 ARCH-CORE-001: bad']);
  });

  it('never turns a command-less run into passed on a passing constitution', () => {
    const out = applyConstitution(report([]), { ok: true, value: passing });
    expect(out.status).toBe('blocked');
  });

  it('still fails a command-less run that has violations', () => {
    expect(applyConstitution(report([]), { ok: true, value: failing }).status).toBe('failed');
  });

  it('blocks the report when the constitution cannot be evaluated', () => {
    const out = applyConstitution(report([{ id: 'test', status: 'passed' }]), {
      ok: false,
      error: { code: 'CONTRACT_INVALID', message: 'bad rule file' },
    });
    expect(out.status).toBe('blocked');
    expect(out.checks.at(-1)).toMatchObject({ id: 'constitution', status: 'blocked', errors: ['bad rule file'] });
  });
});
