// packages/core/src/workflows/budget.test.ts
//
// PORT-4: budget derivation — journal-start-derived wall-clock, the
// fixed 70%/90% economy thresholds, attempt counting, and honest
// absence when the journal cannot establish a start.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RUN_MINUTES,
  ECONOMY_THRESHOLD,
  FINAL_THRESHOLD,
  computeBudget,
  economyFor,
  elapsedMinutesSinceStart,
  phaseAttemptCount,
  runBudgetMinutes,
} from './budget.js';
import type { TddStepRecord } from '../tdd/cycle.js';
import type { JournalEventKind } from '@agentic-sdlc-kit/contracts';
import { appendJournalEvent } from './journal.js';

async function setupProject(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-budget-'));
  await fs.mkdir(path.join(root, '.ai-kit', 'state', 'journal'), { recursive: true });
  return root;
}

/**
 * Write the journal through the kit's own append API — readJournal
 * validates the hash chain, so hand-written JSONL would not parse.
 * `ts` is explicit per event for deterministic elapsed-time tests.
 */
async function writeJournal(
  root: string,
  featureId: string,
  events: ReadonlyArray<{ kind: JournalEventKind; ts: string }>,
): Promise<void> {
  for (const e of events) {
    const res = await appendJournalEvent(root, {
      featureId,
      kind: e.kind,
      actor: { kind: 'kit' },
      payload: {},
      ts: e.ts,
    });
    if (!res.ok) throw new Error(`journal append failed: ${res.error.message}`);
  }
}

const MIN = 60_000;

describe('economyFor — fixed thresholds (PORT-4)', () => {
  it('normal below 70%', () => {
    expect(economyFor(0)).toBe('normal');
    expect(economyFor(ECONOMY_THRESHOLD - 0.001)).toBe('normal');
  });
  it('economy at exactly 70% through 89%', () => {
    expect(economyFor(ECONOMY_THRESHOLD)).toBe('economy');
    expect(economyFor(0.8)).toBe('economy');
    expect(economyFor(FINAL_THRESHOLD - 0.001)).toBe('economy');
  });
  it('final at exactly 90% and above', () => {
    expect(economyFor(FINAL_THRESHOLD)).toBe('final');
    expect(economyFor(1)).toBe('final');
  });
});

describe('runBudgetMinutes — the profile knob', () => {
  it('defaults to 120 without a profile', () => {
    expect(runBudgetMinutes(null)).toBe(DEFAULT_RUN_MINUTES);
    expect(DEFAULT_RUN_MINUTES).toBe(120);
  });
  it('uses the profile ceiling when set', () => {
    expect(runBudgetMinutes({ budgets: { runMinutes: 30 } } as never)).toBe(30);
  });
});

describe('elapsedMinutesSinceStart — honest absence', () => {
  it('null when no journal exists', async () => {
    const root = await setupProject();
    try {
      expect(await elapsedMinutesSinceStart(root, 'FEATURE-001')).toBeNull();
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
  it('null when the journal has no workflow.started', async () => {
    const root = await setupProject();
    try {
      await writeJournal(root, 'FEATURE-001', [{ kind: 'phase.recorded', ts: new Date().toISOString() }]);
      expect(await elapsedMinutesSinceStart(root, 'FEATURE-001')).toBeNull();
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
  it('floors whole minutes since the start event', async () => {
    const root = await setupProject();
    try {
      const started = Date.now() - 10 * MIN - 30_000; // 10.5 min ago
      await writeJournal(root, 'FEATURE-001', [
        { kind: 'workflow.started', ts: new Date(started).toISOString() },
      ]);
      expect(await elapsedMinutesSinceStart(root, 'FEATURE-001')).toBe(10);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
  it('uses the LAST start when a run was started twice', async () => {
    const root = await setupProject();
    try {
      await writeJournal(root, 'FEATURE-001', [
        { kind: 'workflow.started', ts: new Date(Date.now() - 500 * MIN).toISOString() },
        { kind: 'workflow.started', ts: new Date(Date.now() - 5 * MIN).toISOString() },
      ]);
      expect(await elapsedMinutesSinceStart(root, 'FEATURE-001')).toBe(5);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('phaseAttemptCount', () => {
  const rec = (phase: string): TddStepRecord =>
    ({ phase, status: 'passed', timestamp: '2026-12-11T10:00:00.000Z' }) as TddStepRecord;
  it('counts only the current phase attempts', () => {
    const records = [rec('red'), rec('red'), rec('green')];
    expect(phaseAttemptCount(records, 'red')).toBe(2);
    expect(phaseAttemptCount(records, 'green')).toBe(1);
    expect(phaseAttemptCount([], 'refactor')).toBe(0);
  });
});

describe('computeBudget — composition', () => {
  it('returns a normal budget early in a run', async () => {
    const root = await setupProject();
    try {
      await writeJournal(root, 'FEATURE-001', [
        { kind: 'workflow.started', ts: new Date(Date.now() - 10 * MIN).toISOString() },
      ]);
      const budget = await computeBudget(root, 'FEATURE-001', null, [], 'red');
      expect(budget).not.toBeNull();
      expect(budget!.elapsedMinutes).toBe(10);
      expect(budget!.runMinutes).toBe(120);
      expect(budget!.usedRatio).toBeCloseTo(10 / 120, 5);
      expect(budget!.economy).toBe('normal');
      expect(budget!.phaseAttempts).toBe(0);
      expect(budget!.phaseMaxAttempts).toBe(3);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('derives economy at 70% and final at 90% of the profile ceiling', async () => {
    const root = await setupProject();
    try {
      // 84 min of a 120-min default budget = 70% exactly -> economy.
      await writeJournal(root, 'FEATURE-A', [
        { kind: 'workflow.started', ts: new Date(Date.now() - 84 * MIN).toISOString() },
      ]);
      const at70 = await computeBudget(root, 'FEATURE-A', null, null, null);
      expect(at70!.economy).toBe('economy');

      // 108 min of 120 = 90% exactly -> final.
      await writeJournal(root, 'FEATURE-B', [
        { kind: 'workflow.started', ts: new Date(Date.now() - 108 * MIN).toISOString() },
      ]);
      const at90 = await computeBudget(root, 'FEATURE-B', null, null, null);
      expect(at90!.economy).toBe('final');

      // A smaller profile ceiling reaches economy sooner: 7 of 10 min.
      await writeJournal(root, 'FEATURE-C', [
        { kind: 'workflow.started', ts: new Date(Date.now() - 7 * MIN).toISOString() },
      ]);
      const small = await computeBudget(root, 'FEATURE-C', { budgets: { runMinutes: 10 } } as never, null, null);
      expect(small!.economy).toBe('economy');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('caps usedRatio at 1 for a run past its ceiling', async () => {
    const root = await setupProject();
    try {
      await writeJournal(root, 'FEATURE-001', [
        { kind: 'workflow.started', ts: new Date(Date.now() - 500 * MIN).toISOString() },
      ]);
      const budget = await computeBudget(root, 'FEATURE-001', null, null, null);
      expect(budget!.usedRatio).toBe(1);
      expect(budget!.economy).toBe('final');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('absent (null) when the journal cannot establish a start', async () => {
    const root = await setupProject();
    try {
      expect(await computeBudget(root, 'FEATURE-001', null, [], 'red')).toBeNull();
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
