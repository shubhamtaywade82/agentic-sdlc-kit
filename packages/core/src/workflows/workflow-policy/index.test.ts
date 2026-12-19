// KIT-025 — one completion-chain policy (ADR-0041, Workstream D).
//
// Golden table for isCompleteChainFor across every story kind, and the proof
// that the evidence-chain predicate the completion gate calls (hasCompleteChain)
// is this policy and not a second copy that can drift from it.

import { describe, expect, it } from 'vitest';
import type { StoryKind } from '@agentic-sdlc-kit/contracts';
import type { TddPhase, TddStepRecord } from '../../tdd/cycle.js';
import { hasCompleteChain } from '../feature-workflow/chain.js';
import { initialPhaseFor, isCompleteChainFor, workflowPolicyFor } from './index.js';

const PASS = { taskId: 'TASK-001', command: ['node', 'check.js'], classification: null, reason: '' } as const;

function rec(phase: TddPhase, status: 'passed' | 'failed', verification?: TddStepRecord['verification'] | null): TddStepRecord {
  return {
    phase,
    status,
    timestamp: '2026-12-19T00:00:00.000Z',
    ...(verification === null ? {} : { verification: verification ?? PASS }),
  };
}

const red = () => rec('red', 'failed', { ...PASS, classification: 'assertion', reason: 'assertion failure' });
const compileRed = () => rec('red', 'failed', { ...PASS, classification: 'compilation', reason: 'tsc' });
const green = () => rec('green', 'passed');
const refactor = () => rec('refactor', 'passed');
const baseline = () => rec('baseline', 'passed');

const RGR_KINDS: ReadonlyArray<StoryKind | undefined> = ['feature', 'bugfix', 'change', 'chore', undefined];

interface Row {
  readonly name: string;
  readonly records: TddStepRecord[];
  readonly redException?: boolean;
  readonly complete: boolean;
}

const RGR_ROWS: Row[] = [
  { name: 'red -> green -> refactor', records: [red(), green(), refactor()], complete: true },
  { name: 'green -> refactor without exception', records: [green(), refactor()], complete: false },
  { name: 'green -> refactor with a human red exception', records: [green(), refactor()], redException: true, complete: true },
  { name: 'red exception never replaces green', records: [refactor()], redException: true, complete: false },
  { name: 'compilation red does not establish red', records: [compileRed(), green(), refactor()], complete: false },
  { name: 'green without verification', records: [red(), rec('green', 'passed', null), refactor()], complete: false },
  {
    name: 'refactor classified as a failure',
    records: [red(), green(), rec('refactor', 'passed', { ...PASS, classification: 'unclassified' })],
    complete: false,
  },
  { name: 'refactor before green', records: [red(), refactor(), green()], complete: false },
  { name: 'empty history', records: [], complete: false },
];

const REFACTOR_ROWS: Row[] = [
  { name: 'baseline -> refactor', records: [baseline(), refactor()], complete: true },
  { name: 'refactor without baseline', records: [refactor()], complete: false },
  { name: 'baseline without verification', records: [rec('baseline', 'passed', null), refactor()], complete: false },
  { name: 'failed baseline', records: [rec('baseline', 'failed'), refactor()], complete: false },
  { name: 'post-refactor without verification', records: [baseline(), rec('refactor', 'passed', null)], complete: false },
  {
    name: 'post-refactor classified as a failure',
    records: [baseline(), rec('refactor', 'passed', { ...PASS, classification: 'unclassified' })],
    complete: false,
  },
  { name: 'refactor before baseline', records: [refactor(), baseline()], complete: false },
  { name: 'a red exception does not replace the baseline', records: [refactor()], redException: true, complete: false },
  { name: 'red -> green -> refactor is not a refactor chain', records: [red(), green(), refactor()], complete: false },
];

describe('KIT-025 workflow policy: completion chain golden table', () => {
  for (const kind of RGR_KINDS) {
    describe(`story kind ${kind ?? 'legacy'}`, () => {
      it.each(RGR_ROWS)('$name -> complete=$complete', (row) => {
        expect(isCompleteChainFor(kind, row.records, row.redException ?? false)).toBe(row.complete);
      });
    });
  }

  describe('story kind refactor', () => {
    it.each(REFACTOR_ROWS)('$name -> complete=$complete', (row) => {
      expect(isCompleteChainFor('refactor', row.records, row.redException ?? false)).toBe(row.complete);
    });
  });

  it('phases and initial phase follow the kind', () => {
    expect(workflowPolicyFor('refactor').phases).toEqual(['baseline', 'refactor', 'completed']);
    expect(initialPhaseFor('refactor')).toBe('baseline');
    for (const kind of RGR_KINDS) expect(initialPhaseFor(kind)).toBe('red');
  });
});

describe('KIT-025 the completion gate reads the policy', () => {
  const kinds: ReadonlyArray<StoryKind | undefined> = [...RGR_KINDS, 'refactor'];
  const rows = [...RGR_ROWS, ...REFACTOR_ROWS];
  for (const kind of kinds) {
    it(`hasCompleteChain agrees with isCompleteChainFor for ${kind ?? 'legacy'}`, () => {
      for (const row of rows) {
        const exception = row.redException ?? false;
        expect(hasCompleteChain(row.records, exception, kind), row.name).toBe(
          isCompleteChainFor(kind, row.records, exception),
        );
      }
    });
  }
});
