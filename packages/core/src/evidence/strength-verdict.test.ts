// packages/core/src/evidence/strength-verdict.test.ts
//
// Reading the test-strength verdict from `kit verify --strength --json` and
// deciding whether the latest strength run still counts for a git gate moved
// out of agentic-mods evidence-gate (CD-02, ENF-05). Fail closed everywhere:
// only a run that completed, reached its threshold, and matches the current
// repository state inside the configured age is PASS.

import { describe, expect, it } from 'vitest';
import type { StrengthVerdict } from '@agentic-sdlc-kit/contracts/evidence';
import { evaluateStrengthFreshness, parseStrengthVerdict } from './strength.js';

const PROXY_NOTE = 'a mutation score is a proxy for test strength, not proof of correctness';
const run = (strength: unknown) => JSON.stringify({ status: 'passed', checks: [], strength });

const pass: StrengthVerdict = {
  verdict: 'PASS',
  score: 72,
  threshold: 60,
  tool: 'stryker',
  reason: `mutation score 72% meets 60% (${PROXY_NOTE})`,
};
const NOW = 1_700_000_000_000;
const MAX_AGE = 30 * 60_000;

const fresh = {
  verdict: pass,
  ranAt: NOW - 60_000,
  fingerprint: 'abc',
  currentFingerprint: 'abc',
  nowMs: NOW,
  maxAgeMs: MAX_AGE,
};

describe('parseStrengthVerdict', () => {
  it('reads a passed run at or above its threshold as PASS, with the proxy caveat', () => {
    expect(
      parseStrengthVerdict(run({ status: 'passed', score: 72, threshold: 60, tool: 'stryker' })),
    ).toEqual({
      verdict: 'PASS',
      score: 72,
      threshold: 60,
      tool: 'stryker',
      reason: `mutation score 72% meets 60% (${PROXY_NOTE})`,
    });
  });

  it('reads a failed run as FAIL with its score', () => {
    const verdict = parseStrengthVerdict(
      run({ status: 'failed', score: 41, threshold: 60, tool: 'stryker' }),
    );
    expect(verdict.verdict).toBe('FAIL');
    expect(verdict.score).toBe(41);
    expect(verdict.reason).toBe(`mutation score 41% is below 60% (${PROXY_NOTE})`);
  });

  it('reads an incomplete run as UNKNOWN with no score invented', () => {
    const verdict = parseStrengthVerdict(
      run({ status: 'incomplete', threshold: 60, tool: 'stryker' }),
    );
    expect(verdict).toEqual({
      verdict: 'UNKNOWN',
      score: null,
      threshold: 60,
      tool: 'stryker',
      reason: `the mutation run was incomplete; no score (${PROXY_NOTE})`,
    });
  });

  it('refuses a passed status its numbers do not support', () => {
    const verdict = parseStrengthVerdict(run({ status: 'passed', score: 10, threshold: 60 }));
    expect(verdict.verdict).toBe('UNKNOWN');
    expect(verdict.reason).toMatch(/inconsistent, not read as a pass/);
  });

  it('reads missing score or threshold as UNKNOWN', () => {
    expect(parseStrengthVerdict(run({ status: 'passed', threshold: 60 })).verdict).toBe('UNKNOWN');
    const noThreshold = parseStrengthVerdict(run({ status: 'passed', score: 80 }));
    expect(noThreshold.verdict).toBe('UNKNOWN');
    expect(noThreshold.reason).toMatch(/no score or threshold/);
  });

  it('reads a missing strength section as UNKNOWN', () => {
    const verdict = parseStrengthVerdict(JSON.stringify({ status: 'passed', checks: [] }));
    expect(verdict.verdict).toBe('UNKNOWN');
    expect(verdict.reason).toBe(
      'this run has no strength evidence (kit verify --strength was not run, or the kit is older)',
    );
  });

  it('reads non-JSON output as UNKNOWN, never a guessed result', () => {
    expect(parseStrengthVerdict('kit: command not found')).toEqual({
      verdict: 'UNKNOWN',
      score: null,
      threshold: null,
      tool: null,
      reason: 'kit verify did not print JSON, so no strength was read',
    });
  });

  it('reads an unrecognized strength status as UNKNOWN', () => {
    const verdict = parseStrengthVerdict(run({ status: 'maybe', score: 90, threshold: 60 }));
    expect(verdict.verdict).toBe('UNKNOWN');
    expect(verdict.reason).toBe('unrecognized strength status; not read as a result');
  });
});

describe('evaluateStrengthFreshness', () => {
  it('reports no recorded run as UNKNOWN and says how to get one', () => {
    const result = evaluateStrengthFreshness({
      ...fresh,
      verdict: null,
      ranAt: null,
      fingerprint: null,
    });
    expect(result.verdict).toBe('UNKNOWN');
    expect(result.reason).toBe('no strength run recorded; run /evidence-strength');
  });

  it('refuses a stored FAIL or UNKNOWN with the run own reason', () => {
    const failed: StrengthVerdict = {
      ...pass,
      verdict: 'FAIL',
      score: 41,
      reason: 'mutation score 41% is below 60%',
    };
    expect(evaluateStrengthFreshness({ ...fresh, verdict: failed })).toEqual({
      verdict: 'FAIL',
      reason: failed.reason,
    });
    const unknown: StrengthVerdict = {
      ...pass,
      verdict: 'UNKNOWN',
      score: null,
      reason: 'incomplete',
    };
    expect(evaluateStrengthFreshness({ ...fresh, verdict: unknown }).verdict).toBe('UNKNOWN');
  });

  it('passes a current PASS on the same repository state inside the age', () => {
    expect(evaluateStrengthFreshness(fresh)).toEqual({ verdict: 'PASS', reason: pass.reason });
  });

  it('keeps a run exactly at the age boundary current', () => {
    expect(evaluateStrengthFreshness({ ...fresh, ranAt: NOW - MAX_AGE }).verdict).toBe('PASS');
  });

  it('refuses an unreadable repository state as UNKNOWN, never a pass', () => {
    const result = evaluateStrengthFreshness({ ...fresh, currentFingerprint: null });
    expect(result.verdict).toBe('UNKNOWN');
    expect(result.reason).toBe(
      'repository state unreadable, so the strength run cannot be matched to it',
    );
  });

  it('marks files changed after the run as STALE', () => {
    const result = evaluateStrengthFreshness({ ...fresh, currentFingerprint: 'def' });
    expect(result.verdict).toBe('STALE');
    expect(result.reason).toBe('files changed after the strength run');
  });

  it('marks a run recorded without a fingerprint as STALE, not matched to the tree', () => {
    expect(evaluateStrengthFreshness({ ...fresh, fingerprint: null }).verdict).toBe('STALE');
  });

  it('marks a run older than the configured age as STALE', () => {
    const result = evaluateStrengthFreshness({ ...fresh, ranAt: NOW - MAX_AGE - 1 });
    expect(result.verdict).toBe('STALE');
    expect(result.reason).toBe('the strength run is older than the configured age');
  });

  it('marks a run with no start time as STALE', () => {
    expect(evaluateStrengthFreshness({ ...fresh, ranAt: null }).verdict).toBe('STALE');
  });
});
