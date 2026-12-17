// packages/core/src/evidence/strength.ts
//
// The Kit owns the test-strength verdict for a git gate (CD-02, ENF-05). Reads
// the `strength` section of `kit verify --strength --json` strictly and decides
// whether a stored run still counts for the repository now. Fail closed: only
// a run that completed, reached its threshold, and matches the current
// repository state inside the configured age is PASS.
//
// The score is a proxy for test strength: the share of generated mutants the
// suite killed in one run with one tool. It is not proof that the code is
// correct, and the reason text says so.

// Only the dependency-free vocabulary subpath, never the contracts root: the
// lightweight entry (entry.ts) must not load zod. light-entry.test.ts pins it.
import type {
  StrengthFreshnessInput,
  StrengthFreshnessResult,
  StrengthVerdict,
} from '@agentic-sdlc-kit/contracts/evidence';

const PROXY_NOTE = 'a mutation score is a proxy for test strength, not proof of correctness';

function unknown(reason: string): StrengthVerdict {
  return { verdict: 'UNKNOWN', score: null, threshold: null, tool: null, reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function passedVerdict(score: number, threshold: number, tool: string | null): StrengthVerdict {
  if (score >= threshold) {
    return {
      verdict: 'PASS',
      score,
      threshold,
      tool,
      reason: `mutation score ${score}% meets ${threshold}% (${PROXY_NOTE})`,
    };
  }
  return unknown(
    `the kit reported passed, but ${score}% is below ${threshold}%: inconsistent, not read as a pass`,
  );
}

function verdictFromStrength(s: Record<string, unknown>): StrengthVerdict {
  const score = typeof s['score'] === 'number' ? s['score'] : null;
  const threshold = typeof s['threshold'] === 'number' ? s['threshold'] : null;
  const tool = typeof s['tool'] === 'string' ? s['tool'] : null;
  const status = s['status'];

  if (status === 'incomplete') {
    return {
      verdict: 'UNKNOWN',
      score: null,
      threshold,
      tool,
      reason: `the mutation run was incomplete; no score (${PROXY_NOTE})`,
    };
  }
  if (score === null || threshold === null) {
    return unknown(
      `the strength evidence has no score or threshold; not read as a result (${PROXY_NOTE})`,
    );
  }
  if (status === 'passed') return passedVerdict(score, threshold, tool);
  if (status === 'failed') {
    return {
      verdict: 'FAIL',
      score,
      threshold,
      tool,
      reason: `mutation score ${score}% is below ${threshold}% (${PROXY_NOTE})`,
    };
  }
  return unknown('unrecognized strength status; not read as a result');
}

export function parseStrengthVerdict(stdout: string): StrengthVerdict {
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    return unknown('kit verify did not print JSON, so no strength was read');
  }
  if (!isRecord(raw) || !isRecord(raw['strength'])) {
    return unknown(
      'this run has no strength evidence (kit verify --strength was not run, or the kit is older)',
    );
  }
  return verdictFromStrength(raw['strength']);
}

/**
 * Whether the latest strength run still counts for a git gate. Only a PASS on
 * the repository state it was measured on, inside the configured age, counts.
 * Everything else is refused, with the reason. The fingerprint is taken before
 * the run starts, so a change during the run is stale.
 */
export function evaluateStrengthFreshness(input: StrengthFreshnessInput): StrengthFreshnessResult {
  if (input.verdict === null) {
    return { verdict: 'UNKNOWN', reason: 'no strength run recorded; run /evidence-strength' };
  }
  if (input.verdict.verdict !== 'PASS') {
    return { verdict: input.verdict.verdict, reason: input.verdict.reason };
  }
  if (input.currentFingerprint === null) {
    return {
      verdict: 'UNKNOWN',
      reason: 'repository state unreadable, so the strength run cannot be matched to it',
    };
  }
  if (input.fingerprint !== input.currentFingerprint) {
    return { verdict: 'STALE', reason: 'files changed after the strength run' };
  }
  if (input.ranAt === null || input.nowMs - input.ranAt > input.maxAgeMs) {
    return { verdict: 'STALE', reason: 'the strength run is older than the configured age' };
  }
  return { verdict: 'PASS', reason: input.verdict.reason };
}
