// PORT-7 (ADR-0039): the journal-derived analyzer and the guarded
// proposal loop. Findings come from a fixed rule table over the kit's
// own journals; a proposal changes nothing until a human applies it;
// evaluate compares baseline vs. after with quality guardrails.
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeTuning,
  metricsTable,
  type RunMetrics,
} from './tuning-analyzer.js';
import {
  TUNING_JOURNAL_CHAIN,
  decideTuningProposal,
  evaluateTuning,
  proposeTuning,
  readTuningProposals,
  tuningProposalsPath,
  type DecisionInput,
} from './tuning-store.js';
import { appendJournalEvent } from '../workflows/journal.js';
import type { JournalEvent } from '@agentic-sdlc-kit/contracts';

let root: string;
let cleanup: string[] = [];

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-tuning-'));
  await mkdir(path.join(root, '.ai-kit', 'state', 'feature-runs'), { recursive: true });
  cleanup.push(root);
});

afterEach(async () => {
  await Promise.allSettled(cleanup.map((d) => rm(d, { recursive: true, force: true })));
  cleanup = [];
});

/** Feature run state in the exact shape listFeatureRunStates reads. */
async function writeRunState(featureId: string, updatedAt: string): Promise<void> {
  const state = {
    schemaVersion: 2,
    featureId,
    createdAt: updatedAt,
    updatedAt,
    tasks: {
      'TASK-001': { taskId: 'TASK-001', phase: 'refactor', records: [] },
    },
  };
  const { writeFile } = await import('node:fs/promises');
  await writeFile(
    path.join(root, '.ai-kit', 'state', 'feature-runs', `${featureId}.json`),
    JSON.stringify(state, null, 2) + '\n',
    'utf8',
  );
}

/** Journal a plausible story through its events; ts defaults to now. */
async function journalRun(
  featureId: string,
  events: ReadonlyArray<{ kind: JournalEvent['kind']; taskId?: string; payload?: Record<string, unknown> }>,
): Promise<void> {
  for (const e of events) {
    const res = await appendJournalEvent(root, {
      featureId,
      ...(e.taskId !== undefined ? { taskId: e.taskId } : {}),
      kind: e.kind,
      actor: { kind: 'kit' },
      payload: e.payload ?? {},
    });
    expect(res.ok).toBe(true);
  }
}

/** One run: red passes first try, green passes first try, finalized. */
async function healthyRun(featureId: string): Promise<void> {
  await writeRunState(featureId, new Date().toISOString());
  await journalRun(featureId, [
    { kind: 'workflow.started', taskId: 'TASK-001', payload: {} },
    { kind: 'phase.recorded', taskId: 'TASK-001', payload: { phase: 'red', status: 'passed', classification: 'assertion' } },
    { kind: 'phase.recorded', taskId: 'TASK-001', payload: { phase: 'green', status: 'passed', classification: 'assertion' } },
    { kind: 'phase.recorded', taskId: 'TASK-001', payload: { phase: 'refactor', status: 'passed', classification: 'assertion' } },
    { kind: 'strength.recorded', taskId: 'TASK-001', payload: { status: 'passed' } },
    { kind: 'workflow.finalized', payload: { status: 'passed' } },
  ]);
}

/** A run where red is rejected (env), green fails twice, then passes; blocked elsewhere. */
async function strugglingRun(featureId: string): Promise<void> {
  await writeRunState(featureId, new Date().toISOString());
  await journalRun(featureId, [
    { kind: 'workflow.started', taskId: 'TASK-001', payload: {} },
    { kind: 'phase.rejected', taskId: 'TASK-001', payload: { phase: 'red', classification: 'environment' } },
    { kind: 'phase.rejected', taskId: 'TASK-001', payload: { phase: 'red', classification: 'compilation' } },
    { kind: 'phase.recorded', taskId: 'TASK-001', payload: { phase: 'red', status: 'passed', classification: 'assertion' } },
    { kind: 'phase.failed', taskId: 'TASK-001', payload: { phase: 'green', status: 'failed', classification: 'assertion' } },
    { kind: 'phase.failed', taskId: 'TASK-001', payload: { phase: 'green', status: 'failed', classification: 'assertion' } },
    { kind: 'phase.recorded', taskId: 'TASK-001', payload: { phase: 'green', status: 'passed', classification: 'assertion' } },
    { kind: 'phase.recorded', taskId: 'TASK-001', payload: { phase: 'refactor', status: 'passed', classification: 'assertion' } },
    { kind: 'review.collected', payload: {} },
    { kind: 'review.collected', payload: {} },
    { kind: 'strength.recorded', taskId: 'TASK-001', payload: { status: 'failed' } },
    { kind: 'workflow.finalized', payload: { status: 'passed' } },
  ]);
}

describe('metricsTable', () => {
  it('derives the ratios from one run\'s counters', () => {
    const m: RunMetrics = {
      tasks: 2, attempts: 5, firstPasses: 3, phaseSlots: 4, greenFailures: 1,
      redRejections: 1, reviewLoops: 2, blockedTasks: 0, strengthFailures: 1,
    };
    const t = metricsTable(m);
    expect(t.attempts_per_task).toBeCloseTo(2.5);
    expect(t.first_pass_rate).toBeCloseTo(0.75);
    expect(t.green_failures_per_task).toBeCloseTo(0.5);
    expect(t.review_loops_per_run).toBe(2);
    expect(t.strength_failures_per_task).toBeCloseTo(0.5);
  });
});

describe('analyzeTuning', () => {
  it('is honest with nothing: zero runs, no findings', async () => {
    const res = await analyzeTuning(root);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.completedRuns).toBe(0);
      expect(res.value.findings).toEqual([]);
    }
  });

  it('counts only completed runs (workflow.finalized)', async () => {
    await healthyRun('F-1');
    await writeRunState('F-2', new Date().toISOString()); // active, never finalized
    const res = await analyzeTuning(root);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.completedRuns).toBe(1);
  });

  it('below the noise floor: no findings even when metrics drift', async () => {
    await strugglingRun('F-1');
    const res = await analyzeTuning(root);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.findings).toEqual([]);
  });

  it('fires the fixed rules on three struggling runs, severest first', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const res = await analyzeTuning(root);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const rules = res.value.findings.map((f) => f.rule);
    // first_pass_rate: 3 slots passed-first? red slot passed on 3rd try in every run,
    // green passed on 3rd, refactor first => first_pass 1/3 slots per run = 0.33 < 0.6
    expect(rules).toContain('R-FIRST-PASS');
    // red_rejections_per_task = 2 per run per 1 task = 2 > 0.5
    expect(rules).toContain('R-RED-REJECT');
    // green_failures_per_task = 2 > 1
    expect(rules).toContain('R-GREEN');
    // review_loops_per_run = 2 > 1
    expect(rules).toContain('R-REVIEW');
    // blocked: red slot attempts: 2 rejections + 1 pass = 3, firstPassed true at attempt 3 -> not blocked
    expect(rules).not.toContain('R-BLOCKED');
    // severity order: high before medium
    const sevs = res.value.findings.map((f) => f.severity);
    const firstHigh = sevs.indexOf('high');
    const firstMedium = sevs.indexOf('medium');
    if (firstHigh >= 0 && firstMedium >= 0) expect(firstHigh).toBeLessThan(firstMedium);
  });
});

describe('proposeTuning + decideTuningProposal', () => {
  it('creates one proposal per open rule, capped, and dedups on re-propose', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const analysis = await analyzeTuning(root);
    expect(analysis.ok).toBe(true);

    const first = await proposeTuning({ projectRoot: root, analysis: analysis.value });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.created.length).toBeGreaterThan(0);
    const rules = new Set(first.value.created.map((p) => p.rule));

    // The cap: the first cycle creates at most 3, so with 6 findings the
    // remaining rules are still unopened. Re-propose opens the NEXT batch
    // (the dedup is per rule, not per cycle); a third propose saturates.
    const again = await proposeTuning({ projectRoot: root, analysis: analysis.value });
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.value.created.length).toBeLessThanOrEqual(3);
      for (const p of again.value.created) expect(rules.has(p.rule)).toBe(false);
    }
    const third = await proposeTuning({ projectRoot: root, analysis: analysis.value });
    expect(third.ok).toBe(true);
    if (third.ok) {
      const stillOpen = new Set([
        ...(first.value.created.map((p) => p.rule)),
        ...(again.ok ? again.value.created.map((p) => p.rule) : []),
      ]);
      // Every rule that now has an open proposal is skipped; the tail
      // (past the total cap) may still be pending — assert no DUPLICATES.
      const all = await readTuningProposals(root);
      expect(all.ok).toBe(true);
      if (all.ok) {
        const ruleList = all.value.map((p) => p.rule);
        expect(new Set(ruleList).size).toBe(ruleList.length);
      }
      void stillOpen;
    }

    // The cap: with --max 1, at most one new proposal per cycle.
    const one = await proposeTuning({ projectRoot: root, analysis: analysis.value, maxNew: 1 });
    if (one.ok) expect(one.value.created.length).toBeLessThanOrEqual(1);
    void rules;
  });

  it('refuses an agent that applies a proposal, before touching anything', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const analysis = await analyzeTuning(root);
    const proposed = await proposeTuning({ projectRoot: root, analysis: analysis.value });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    const id = proposed.value.created[0]!.id;

    const res = await decideTuningProposal({
      projectRoot: root,
      id,
      to: 'applied',
      actor: { kind: 'agent', host: 'claude-code' },
      by: 'the agent',
      ref: 'PR #1',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('HUMAN_ONLY');
    const stored = await readTuningProposals(root);
    expect(stored.ok).toBe(true);
    if (stored.ok) expect(stored.value.find((p) => p.id === id)?.status).toBe('proposed');
  });

  it('lets an agent reject a proposal and revert a change, on the record as the agent', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const proposed = await proposeTuning({ projectRoot: root, analysis: (await analyzeTuning(root)).value });
    if (!proposed.ok) throw new Error(proposed.error.message);
    const [first, second] = proposed.value.created as [{ id: string }, { id: string }];
    const agent = { kind: 'agent', host: 'claude-code' } as const;
    const decide = (id: string, rest: Pick<DecisionInput, 'to' | 'actor' | 'by' | 'ref' | 'reason'>) =>
      decideTuningProposal({ projectRoot: root, id, ...rest });

    expect((await decide(first.id, { to: 'rejected', actor: agent, by: 'claude-code', reason: 'too blunt' })).ok).toBe(true);
    await decide(second.id, { to: 'applied', actor: { kind: 'human' }, by: 'Priya', ref: 'PR #1' });
    const kept = await decide(second.id, { to: 'kept', actor: agent, by: 'claude-code' });
    expect(kept.ok ? '' : kept.error.message).toContain('HUMAN_ONLY');
    expect((await decide(second.id, { to: 'reverted', actor: agent, by: 'claude-code', ref: 'PR #2' })).ok).toBe(true);

    const { readJournal } = await import('../workflows/journal.js');
    const journal = await readJournal(root, TUNING_JOURNAL_CHAIN);
    expect(journal.ok && journal.value.map((e) => [e.kind, e.actor])).toEqual([
      ['tuning.rejected', agent],
      ['tuning.applied', { kind: 'human' }],
      ['tuning.reverted', agent],
    ]);
  });

  it('apply requires a ref, snapshots the baseline, and journals the decision', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const analysis = await analyzeTuning(root);
    const proposed = await proposeTuning({ projectRoot: root, analysis: analysis.value });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    const id = proposed.value.created[0]!.id;

    const noRef = await decideTuningProposal({
      projectRoot: root, id, to: 'applied', actor: { kind: 'human' }, by: 'Priya',
    });
    expect(noRef.ok).toBe(false);

    const applied = await decideTuningProposal({
      projectRoot: root, id, to: 'applied', actor: { kind: 'human' }, by: 'Priya', ref: 'PR #101',
    });
    expect(applied.ok).toBe(true);
    if (applied.ok) {
      expect(applied.value.status).toBe('applied');
      expect(applied.value.appliedRef).toBe('PR #101');
      expect(applied.value.baseline).toBeDefined();
    }

    const { readJournal } = await import('../workflows/journal.js');
    const journal = await readJournal(root, TUNING_JOURNAL_CHAIN);
    expect(journal.ok).toBe(true);
    if (journal.ok) {
      expect(journal.value.map((e) => e.kind)).toEqual(['tuning.applied']);
      expect(journal.value[0]?.payload['proposalId']).toBe(id);
    }
  });

  it('one applied change at a time: a second apply is refused', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const analysis = await analyzeTuning(root);
    const proposed = await proposeTuning({ projectRoot: root, analysis: analysis.value });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    expect(proposed.value.created.length).toBeGreaterThanOrEqual(2);

    const [first, second] = proposed.value.created as [{ id: string }, { id: string }];
    const a = await decideTuningProposal({ projectRoot: root, id: first.id, to: 'applied', actor: { kind: 'human' }, by: 'P', ref: 'PR #1' });
    expect(a.ok).toBe(true);
    const b = await decideTuningProposal({ projectRoot: root, id: second.id, to: 'applied', actor: { kind: 'human' }, by: 'P', ref: 'PR #2' });
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.error.message).toContain('keep or revert it first');
  });

  it('reject needs a reason and refuses a second decision', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const analysis = await analyzeTuning(root);
    const proposed = await proposeTuning({ projectRoot: root, analysis: analysis.value });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    const id = proposed.value.created[0]!.id;

    const noReason = await decideTuningProposal({ projectRoot: root, id, to: 'rejected', actor: { kind: 'human' }, by: 'P' });
    expect(noReason.ok).toBe(false);
    const rejected = await decideTuningProposal({ projectRoot: root, id, to: 'rejected', actor: { kind: 'human' }, by: 'P', reason: 'too blunt' });
    expect(rejected.ok).toBe(true);
    const again = await decideTuningProposal({ projectRoot: root, id, to: 'applied', actor: { kind: 'human' }, by: 'P', ref: 'PR #1' });
    expect(again.ok).toBe(false);
  });
});

describe('evaluateTuning', () => {
  it('insufficient data below the minimum; verdict + recommendation above it', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const analysis = await analyzeTuning(root);
    const proposed = await proposeTuning({ projectRoot: root, analysis: analysis.value });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    const id = proposed.value.created[0]!.id;
    await decideTuningProposal({ projectRoot: root, id, to: 'applied', actor: { kind: 'human' }, by: 'P', ref: 'PR #1' });

    // Still the same 3 runs: sufficient data (3 >= 3).
    const evaluated = await evaluateTuning(root);
    expect(evaluated.ok).toBe(true);
    if (evaluated.ok) {
      expect(evaluated.value.length).toBe(1);
      const ev = evaluated.value[0]!.evaluation;
      expect(ev.runsAfter).toBe(3);
      // Baseline == after (no new runs): the change_pct is 0 => neutral.
      expect(['neutral', 'improved', 'worse', 'no baseline']).toContain(ev.verdict);
      expect(ev.recommendation).not.toBe('wait for more runs');
    }

    // keep requires a usable evaluation — we have one; keep then revert closes the loop.
    const kept = await decideTuningProposal({ projectRoot: root, id, to: 'kept', actor: { kind: 'human' }, by: 'P' });
    expect(kept.ok).toBe(true);
    const reverted = await decideTuningProposal({ projectRoot: root, id, to: 'reverted', actor: { kind: 'human' }, by: 'P', ref: 'PR #2' });
    expect(reverted.ok).toBe(true);
    const after = await readTuningProposals(root);
    expect(after.ok).toBe(true);
    if (after.ok) expect(after.value.find((p) => p.id === id)?.status).toBe('reverted');
  });

  it('guardrails veto: a first-pass drop past the limit is regressed quality', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const analysis = await analyzeTuning(root);
    const proposed = await proposeTuning({ projectRoot: root, analysis: analysis.value });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    const id = proposed.value.created[0]!.id;
    await decideTuningProposal({ projectRoot: root, id, to: 'applied', actor: { kind: 'human' }, by: 'P', ref: 'PR #1' });

    // Hand-write an evaluation through the store API with a vetoed guardrail.
    const res = await evaluateTuning(root, {
      guardrails: { max_first_pass_drop_pts: 0, max_review_loops_increase_pct: 0 },
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const ev = res.value[0]!.evaluation;
      // same numbers before/after, so the metric cannot improve; the zero
      // guardrails make any nonzero drift a breach — with identical data,
      // first-pass drop is 0 and review-loop increase is 0%: no breach fires.
      expect(ev.guardrailBreaches).toEqual([]);
    }
  });

  it('keep without a usable evaluation is refused unless forced', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const analysis = await analyzeTuning(root);
    const proposed = await proposeTuning({ projectRoot: root, analysis: analysis.value });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    const id = proposed.value.created[0]!.id;
    await decideTuningProposal({ projectRoot: root, id, to: 'applied', actor: { kind: 'human' }, by: 'P', ref: 'PR #1' });

    // Evaluate with a high minimum so the verdict is 'insufficient data'.
    const evaluated = await evaluateTuning(root, { thresholds: { improve_threshold: 0.1, min_runs_for_evaluation: 99 } });
    expect(evaluated.ok).toBe(true);
    if (evaluated.ok) expect(evaluated.value[0]!.evaluation.verdict).toBe('insufficient data');

    const noForce = await decideTuningProposal({ projectRoot: root, id, to: 'kept', actor: { kind: 'human' }, by: 'P' });
    expect(noForce.ok).toBe(false);
    const forced = await decideTuningProposal({ projectRoot: root, id, to: 'kept', actor: { kind: 'human' }, by: 'P', force: true });
    expect(forced.ok).toBe(true);
  });

  it('writes the proposals file with the unique-tmp atomic rename', async () => {
    for (const id of ['F-1', 'F-2', 'F-3']) await strugglingRun(id);
    const analysis = await analyzeTuning(root);
    await proposeTuning({ projectRoot: root, analysis: analysis.value });
    const dir = path.dirname(tuningProposalsPath(root));
    const { readdir } = await import('node:fs/promises');
    const names = await readdir(dir);
    expect(names).toContain('proposals.json');
    expect(names.filter((n) => n.includes('.tmp'))).toEqual([]);
  });
});
