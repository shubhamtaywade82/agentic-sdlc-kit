// packages/core/src/readiness/release.verdict.test.ts
//
// SPEC §10.3 — the release readiness truth table. GO requires everything
// passing and recorded with nothing remaining; CONDITIONAL_GO tolerates
// only explicitly permitted, documented, non-blocking conditions; NO_GO
// is the verdict for any mandatory failure, missing approval, or
// unpermitted open condition. No failing input ever yields GO.

import { describe, expect, it } from 'vitest';
import { releaseReadinessVerdict, type ReadinessCheck, type ReadinessInput } from './verdict.js';

const pass = (id: string, mandatory = true): ReadinessCheck => ({ id, mandatory, status: 'pass' });
const fail = (id: string, mandatory = true): ReadinessCheck => ({ id, mandatory, status: 'fail' });
const missing = (id: string, mandatory = true): ReadinessCheck => ({ id, mandatory, status: 'missing' });
const manual = (id: string, mandatory = true): ReadinessCheck => ({ id, mandatory, status: 'manual' });

function input(over: Partial<ReadinessInput> = {}): ReadinessInput {
  return {
    checks: [pass('tests'), pass('lint')],
    approvals: [{ id: 'release-approval', recorded: true }],
    ...over,
  };
}

describe('GO', () => {
  it('all mandatory checks pass and approvals are recorded, nothing remains', () => {
    expect(releaseReadinessVerdict(input())).toBe('GO');
  });

  it('a permitted-but-not-open condition is inert', () => {
    expect(releaseReadinessVerdict(input({ permittedConditions: ['stale-docs'] }))).toBe('GO');
  });
});

describe('CONDITIONAL_GO', () => {
  it('only explicitly permitted open conditions remain', () => {
    expect(
      releaseReadinessVerdict(input({ openConditions: ['stale-docs'], permittedConditions: ['stale-docs'] })),
    ).toBe('CONDITIONAL_GO');
  });

  it('a mandatory manual check is an open condition, never an automated PASS', () => {
    expect(releaseReadinessVerdict(input({ checks: [pass('tests'), manual('deploy-review')] }))).toBe('NO_GO');
    expect(
      releaseReadinessVerdict({
        checks: [pass('tests'), manual('deploy-review')],
        approvals: [{ id: 'release-approval', recorded: true }],
        permittedConditions: ['deploy-review'],
      }),
    ).toBe('CONDITIONAL_GO');
  });

  it('a failing optional check is an open condition that must be permitted', () => {
    const withFailingOptional = input({
      checks: [pass('tests'), pass('lint'), fail('optional-flake', false)],
    });
    expect(releaseReadinessVerdict(withFailingOptional)).toBe('NO_GO');
    expect(
      releaseReadinessVerdict({
        ...input(),
        checks: [pass('tests'), pass('lint'), fail('optional-flake', false)],
        permittedConditions: ['optional-flake'],
      }),
    ).toBe('CONDITIONAL_GO');
  });
});

describe('NO_GO', () => {
  it('a failing mandatory check is NO_GO even when everything else passes', () => {
    expect(releaseReadinessVerdict(input({ checks: [pass('tests'), fail('lint')] }))).toBe('NO_GO');
  });

  it('a missing mandatory check is NO_GO', () => {
    expect(releaseReadinessVerdict(input({ checks: [pass('tests'), missing('lint')] }))).toBe('NO_GO');
  });

  it('an unrecorded required approval is NO_GO', () => {
    expect(
      releaseReadinessVerdict(input({ approvals: [{ id: 'release-approval', recorded: false }] })),
    ).toBe('NO_GO');
  });

  it('an open condition that is not explicitly permitted is NO_GO', () => {
    expect(releaseReadinessVerdict(input({ openConditions: ['undocumented-risk'] }))).toBe('NO_GO');
  });

  it('partially permitted open conditions do not pass', () => {
    expect(
      releaseReadinessVerdict({
        checks: [pass('tests')],
        approvals: [{ id: 'a', recorded: true }],
        openConditions: ['permitted-one', 'not-permitted'],
        permittedConditions: ['permitted-one'],
      }),
    ).toBe('NO_GO');
  });
});
