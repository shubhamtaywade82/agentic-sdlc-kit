// packages/core/src/tdd/host-gate.test.ts
//
// The host TDD write gate: the pure transition function, the production-write
// rule and the test-path rule a host (agentic-mods tdd-conductor) uses to
// decide whether an Edit/Write may touch production code. ADR-ECO-003 makes
// the Kit the authority for TDD transitions, so these rules live here and the
// host only stores the phase and reports events.
//
// The transition table below is the complete domain (5 phases x 7 events).
// It is the behaviour agentic-mods shipped in packages/core/src/tdd.ts, kept
// verbatim, including the reason strings a host shows to the user.

import { describe, expect, it } from 'vitest';
import {
  TDD_GATE_EVENTS,
  TDD_GATE_PHASES,
  type TddGateEvent,
  type TddGatePhase,
  type TddGateTransition,
} from '@agentic-sdlc-kit/contracts/tdd-gate';
import {
  isTestPath,
  nextTddGatePhase,
  productionWriteAllowed,
  tddWriteVerdict,
} from './host-gate.js';

const ok = (phase: TddGatePhase): TddGateTransition => ({ ok: true, phase });
const no = (reason: string): TddGateTransition => ({ ok: false, reason });

const TABLE: Record<TddGateEvent, Record<TddGatePhase, TddGateTransition>> = {
  'red-verified': {
    idle: ok('red'),
    red: no('RED is not valid from red'),
    green: no('RED is not valid from green'),
    refactor: ok('red'),
    complete: ok('red'),
  },
  'green-verified': {
    idle: no('GREEN is not valid from idle'),
    red: ok('green'),
    green: no('GREEN is not valid from green'),
    refactor: ok('refactor'),
    complete: no('GREEN is not valid from complete'),
  },
  refactor: {
    idle: no('REFACTOR needs GREEN first; now idle'),
    red: no('REFACTOR needs GREEN first; now red'),
    green: ok('refactor'),
    refactor: no('REFACTOR needs GREEN first; now refactor'),
    complete: no('REFACTOR needs GREEN first; now complete'),
  },
  complete: {
    idle: no('a cycle completes from GREEN or REFACTOR; now idle'),
    red: no('a cycle completes from GREEN or REFACTOR; now red'),
    green: ok('complete'),
    refactor: ok('complete'),
    complete: no('a cycle completes from GREEN or REFACTOR; now complete'),
  },
  'red-rejected': {
    idle: ok('idle'),
    red: ok('red'),
    green: ok('green'),
    refactor: ok('refactor'),
    complete: ok('complete'),
  },
  'green-rejected': {
    idle: ok('idle'),
    red: ok('red'),
    green: ok('green'),
    refactor: ok('refactor'),
    complete: ok('complete'),
  },
  exception: {
    idle: ok('idle'),
    red: ok('red'),
    green: ok('green'),
    refactor: ok('refactor'),
    complete: ok('complete'),
  },
};

describe('nextTddGatePhase', () => {
  it('covers the whole vocabulary', () => {
    expect(Object.keys(TABLE).sort()).toEqual([...TDD_GATE_EVENTS].sort());
  });

  for (const event of TDD_GATE_EVENTS) {
    for (const phase of TDD_GATE_PHASES) {
      it(`${phase} + ${event} -> ${JSON.stringify(TABLE[event][phase])}`, () => {
        expect(nextTddGatePhase(phase, event)).toEqual(TABLE[event][phase]);
      });
    }
  }

  it('fails closed on an unknown phase, whatever the event', () => {
    for (const event of TDD_GATE_EVENTS) {
      const result = nextTddGatePhase('teleport' as TddGatePhase, event);
      expect(result).toEqual(no('unknown TDD gate phase: teleport'));
    }
  });

  it('fails closed on an unknown event', () => {
    const result = nextTddGatePhase('green', 'skip-ahead' as TddGateEvent);
    expect(result).toEqual(no('unknown TDD gate event: skip-ahead'));
  });
});

describe('productionWriteAllowed', () => {
  it('allows production writes only after a verified RED or during REFACTOR', () => {
    const allowed = TDD_GATE_PHASES.filter((phase) => productionWriteAllowed(phase));
    expect(allowed).toEqual(['red', 'refactor']);
  });

  it('denies an unknown phase', () => {
    expect(productionWriteAllowed('teleport' as TddGatePhase)).toBe(false);
  });
});

describe('isTestPath', () => {
  it.each([
    'src/foo.test.ts',
    'src/foo.spec.tsx',
    'pkg/__tests__/foo.ts',
    'test/foo.rb',
    'tests/unit/foo.py',
    'spec_helper/test/x.js',
    'svc/handler_test.go',
    'app/models_test.py',
    'app/test_models.py',
    'C:\\repo\\src\\foo.test.ts',
    'pkg\\__tests__\\foo.ts',
    'spec/models/user_spec.rb',
    'spec/support/factories.rb',
    'engines/billing/spec/requests/invoices_spec.rb',
    'lib/parser_spec.rb',
  ])('treats %s as a test path', (path) => {
    expect(isTestPath(path)).toBe(true);
  });

  it.each([
    'src/foo.ts',
    'src/testing.ts',
    'src/contest/foo.ts',
    'lib/attest.rb',
    'app/models.py',
    'app/test_models.rb',
    'svc/handler_test.rs',
    'lib/spectrum.rb',
    'app/models/inspector.rb',
    'app/specs.rb',
    '',
  ])('treats %s as production code', (path) => {
    expect(isTestPath(path)).toBe(false);
  });
});

describe('tddWriteVerdict (ADR-0052)', () => {
  const STRICT = ['advisory', 'enforced', 'lockdown'] as const;

  it('allows production writes after a verified RED or during REFACTOR, under any strictness', () => {
    for (const strictness of STRICT) {
      for (const governedRunActive of [true, false]) {
        for (const phase of ['red', 'refactor'] as const) {
          expect(tddWriteVerdict(phase, { strictness, governedRunActive }).verdict).toBe('allow');
        }
      }
    }
  });

  it('denies production writes at GREEN: the cycle is in progress', () => {
    for (const strictness of STRICT) {
      for (const governedRunActive of [true, false]) {
        expect(tddWriteVerdict('green', { strictness, governedRunActive }).verdict).toBe('deny');
      }
    }
  });

  it('advises only at advisory strictness when no cycle is in progress and no run is active', () => {
    for (const phase of ['idle', 'complete'] as const) {
      const result = tddWriteVerdict(phase, { strictness: 'advisory', governedRunActive: false });
      expect(result.verdict).toBe('advise');
      expect(result.reason).toMatch(/proceeds/);
    }
  });

  it('denies with no cycle at enforced strictness, the default when no setting exists', () => {
    for (const phase of ['idle', 'complete'] as const) {
      expect(tddWriteVerdict(phase, { strictness: 'enforced', governedRunActive: false })).toEqual({
        verdict: 'deny',
        reason: 'enforced strictness: write a failing test first',
      });
    }
  });

  it('denies with no cycle when a governed run is active or the project is in lockdown', () => {
    for (const phase of ['idle', 'complete'] as const) {
      expect(
        tddWriteVerdict(phase, { strictness: 'advisory', governedRunActive: true }).verdict,
      ).toBe('deny');
      expect(
        tddWriteVerdict(phase, { strictness: 'lockdown', governedRunActive: false }).verdict,
      ).toBe('deny');
    }
  });

  it('never allows more than productionWriteAllowed inside a cycle', () => {
    for (const phase of TDD_GATE_PHASES) {
      if (phase === 'idle' || phase === 'complete') continue;
      const verdict = tddWriteVerdict(phase, { strictness: 'advisory', governedRunActive: false });
      expect(verdict.verdict === 'allow').toBe(productionWriteAllowed(phase));
    }
  });

  it('fails closed on an unknown phase or strictness', () => {
    expect(
      tddWriteVerdict('teleport' as TddGatePhase, {
        strictness: 'advisory',
        governedRunActive: false,
      }),
    ).toEqual({ verdict: 'deny', reason: 'unknown TDD gate phase: teleport' });
    expect(
      tddWriteVerdict('idle', {
        strictness: 'relaxed' as 'advisory',
        governedRunActive: false,
      }),
    ).toEqual({ verdict: 'deny', reason: 'unknown strictness: relaxed' });
  });
});
