// packages/core/src/evidence/evidence-checks.test.ts
//
// Evidence freshness and verdict rollup moved out of agentic-mods evidence-gate
// (CD-02, ENF-05). The Kit owns the rules: a check passes only when a run of the
// configured command exited zero on the current repository state, inside the
// configured age. Everything else fails closed.

import { describe, expect, it } from 'vitest';
import type {
  EvidenceCheckRecord,
  EvidenceCheckStatus,
  EvidenceVerdict,
} from '@agentic-sdlc-kit/contracts/evidence';
import { evaluateEvidenceChecks, overallEvidenceVerdict, worstEvidenceVerdict } from './checks.js';

const NOW = 1_700_000_000_000;
const MAX_AGE = 30 * 60_000;
const FINGERPRINT = 'sha256:current';

function record(over: Partial<EvidenceCheckRecord<'build'>> = {}): EvidenceCheckRecord<'build'> {
  return {
    check: 'build',
    argv: ['npm', 'run', 'build'],
    exitCode: 0,
    fingerprint: FINGERPRINT,
    ranAt: NOW - 60_000,
    durationMs: 1000,
    source: 'run',
    ...over,
  };
}

function evaluate(latest: EvidenceCheckRecord<'build'> | null): EvidenceCheckStatus<'build'>[] {
  return evaluateEvidenceChecks<'build'>({
    required: ['build'],
    latest: new Map(latest === null ? [] : [[latest.check, latest] as const]),
    currentFingerprint: FINGERPRINT,
    nowMs: NOW,
    maxAgeMs: MAX_AGE,
  });
}

describe('evaluateEvidenceChecks', () => {
  it('reports a check with no record as UNKNOWN, not run', () => {
    expect(evaluate(null)).toEqual([
      { check: 'build', verdict: 'UNKNOWN', reason: 'not run', record: null },
    ]);
  });

  it('never reads an observed tool output as a pass', () => {
    const status = evaluate(record({ source: 'observed' }))[0];
    expect(status?.verdict).toBe('UNKNOWN');
    expect(status?.reason).toBe('observed only; never a pass');
  });

  it('treats a missing exit code as UNKNOWN', () => {
    const status = evaluate(record({ exitCode: null }))[0];
    expect(status?.verdict).toBe('UNKNOWN');
    expect(status?.reason).toBe('exit code unavailable');
  });

  it('reads a non-zero exit as FAIL, even when the record is stale', () => {
    const status = evaluate(
      record({ exitCode: 2, fingerprint: 'sha256:old', ranAt: NOW - MAX_AGE - 1 }),
    )[0];
    expect(status?.verdict).toBe('FAIL');
    expect(status?.reason).toBe('exit 2');
  });

  it('reads an unreadable repository state as UNKNOWN, not a pass', () => {
    const status = evaluateEvidenceChecks<'build'>({
      required: ['build'],
      latest: new Map([['build', record()]]),
      currentFingerprint: null,
      nowMs: NOW,
      maxAgeMs: MAX_AGE,
    })[0];
    expect(status?.verdict).toBe('UNKNOWN');
    expect(status?.reason).toBe('repository state unreadable');
  });

  it('reads a run on a different fingerprint as STALE', () => {
    const status = evaluate(record({ fingerprint: 'sha256:old' }))[0];
    expect(status?.verdict).toBe('STALE');
    expect(status?.reason).toBe('files changed after the run');
  });

  it('reads a run older than the configured age as STALE', () => {
    const status = evaluate(record({ ranAt: NOW - MAX_AGE - 1 }))[0];
    expect(status?.verdict).toBe('STALE');
    expect(status?.reason).toBe('older than the configured age');
  });

  it('keeps a run exactly at the age boundary current', () => {
    expect(evaluate(record({ ranAt: NOW - MAX_AGE }))[0]?.verdict).toBe('PASS');
  });

  it('reads a current passing run as PASS and keeps its record', () => {
    const current = record();
    expect(evaluate(current)[0]).toEqual({
      check: 'build',
      verdict: 'PASS',
      reason: 'current',
      record: current,
    });
  });

  it('evaluates every required check in order and independently', () => {
    const statuses = evaluateEvidenceChecks<'build' | 'test'>({
      required: ['build', 'test'],
      latest: new Map([
        ['build', record()],
        ['test', record({ check: 'test', exitCode: 1 })],
      ]),
      currentFingerprint: FINGERPRINT,
      nowMs: NOW,
      maxAgeMs: MAX_AGE,
    });
    expect(statuses.map((status) => [status.check, status.verdict])).toEqual([
      ['build', 'PASS'],
      ['test', 'FAIL'],
    ]);
  });
});

describe('worstEvidenceVerdict', () => {
  it('ranks FAIL above UNKNOWN above STALE above PASS', () => {
    expect(worstEvidenceVerdict([])).toBe('UNKNOWN');
    expect(worstEvidenceVerdict(['PASS'])).toBe('PASS');
    expect(worstEvidenceVerdict(['PASS', 'STALE'])).toBe('STALE');
    expect(worstEvidenceVerdict(['PASS', 'UNKNOWN'])).toBe('UNKNOWN');
    expect(worstEvidenceVerdict(['STALE', 'UNKNOWN'])).toBe('UNKNOWN');
    expect(worstEvidenceVerdict(['PASS', 'FAIL', 'UNKNOWN'])).toBe('FAIL');
  });

  it('fails closed on an unknown verdict value', () => {
    expect(worstEvidenceVerdict(['bogus' as EvidenceVerdict])).toBe('UNKNOWN');
    expect(worstEvidenceVerdict(['PASS', 'bogus' as EvidenceVerdict])).toBe('UNKNOWN');
  });
});

describe('overallEvidenceVerdict', () => {
  it('is the worst verdict of the checks and UNKNOWN when there are none', () => {
    expect(overallEvidenceVerdict([])).toBe('UNKNOWN');
    expect(overallEvidenceVerdict(evaluate(record()))).toBe('PASS');
    expect(overallEvidenceVerdict(evaluate(record({ exitCode: 1 })))).toBe('FAIL');
    expect(overallEvidenceVerdict(evaluate(record({ fingerprint: 'sha256:old' })))).toBe('STALE');
    expect(overallEvidenceVerdict(evaluate(null))).toBe('UNKNOWN');
  });
});
