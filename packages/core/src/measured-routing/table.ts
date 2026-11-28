// packages/core/src/measured-routing/table.ts
//
// Empirical routing (roadmap Phase 7, issue #48). Pure: aggregates observed runs into a table and
// refines the static M12 policy's default with it. The rules, in order:
//   1. An explicitly requested model always wins. Measured evidence never overrides it.
//   2. A cell with fewer than `minSamples` observations never drives a choice. It is reported only.
//   3. `suggest-only` (the default) keeps the policy's default model and reports what the table
//      would choose. Only `measured` changes the model.
//   4. A candidate must fit the cost ceiling. The winner has the highest lower bound on success.

import type { MeasuredRoutingObservation } from '@agentic-sdlc-kit/contracts';
import { wilson95 } from '../bench/score.js';

export const DEFAULT_MIN_SAMPLES = 30;

export interface Cell {
  readonly taskType: string;
  readonly model: string;
  readonly effort: string;
  readonly n: number;
  readonly successes: number;
  readonly successRate: number;
  readonly interval95: { low: number; high: number };
  readonly medianCostUnits: number;
  readonly medianLatencyMs: number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2 : (sorted[mid] ?? 0);
}

/** One cell per (task type, model, effort), sorted for a deterministic table. */
export function aggregateObservations(observations: readonly MeasuredRoutingObservation[]): Cell[] {
  const groups = new Map<string, MeasuredRoutingObservation[]>();
  for (const o of observations) {
    const key = [o.taskType, o.model, o.effort].join('\u0000');
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  return [...groups.values()]
    .map((rows): Cell => {
      const first = rows[0] as MeasuredRoutingObservation;
      const n = rows.length;
      const successes = rows.filter((r) => r.verdict === 'passed').length;
      return {
        taskType: first.taskType,
        model: first.model,
        effort: first.effort,
        n,
        successes,
        successRate: successes / n,
        interval95: wilson95(successes, n) ?? { low: 0, high: 0 },
        medianCostUnits: median(rows.map((r) => r.costUnits)),
        medianLatencyMs: median(rows.map((r) => r.latencyMs)),
      };
    })
    .sort((a, b) => `${a.taskType}/${a.model}/${a.effort}`.localeCompare(`${b.taskType}/${b.model}/${b.effort}`));
}

export type RoutingMode = 'suggest-only' | 'measured';

export interface MeasuredRoutingRequest {
  readonly taskType: string;
  // The M12 policy's default model: what routing keeps unless measured evidence clears the bar.
  readonly policyDefaultModel: string;
  readonly requestedModel?: string;
  readonly mode: RoutingMode;
  readonly minSamples?: number;
  readonly costCeilingUnits?: number;
}

export interface MeasuredRoutingChoice {
  readonly model: string;
  readonly reason: string;
  // The cell the table would choose. Shown in suggest-only mode, and whenever it was chosen.
  readonly suggestion: Cell | null;
}

function eligibleCells(cells: readonly Cell[], req: MeasuredRoutingRequest): Cell[] {
  const minSamples = req.minSamples ?? DEFAULT_MIN_SAMPLES;
  return cells
    .filter((c) => c.taskType === req.taskType && c.n >= minSamples)
    .filter((c) => req.costCeilingUnits === undefined || c.medianCostUnits <= req.costCeilingUnits)
    .sort((a, b) => b.interval95.low - a.interval95.low || a.model.localeCompare(b.model));
}

export function chooseModel(cells: readonly Cell[], req: MeasuredRoutingRequest): MeasuredRoutingChoice {
  if (req.requestedModel !== undefined) {
    return {
      model: req.requestedModel,
      reason: 'the model was explicitly requested; measured routing does not override it',
      suggestion: null,
    };
  }
  const minSamples = req.minSamples ?? DEFAULT_MIN_SAMPLES;
  const best = eligibleCells(cells, req)[0] ?? null;
  if (best === null) {
    return {
      model: req.policyDefaultModel,
      reason: `no cell has ${minSamples}+ observations within budget; keeping the policy default`,
      suggestion: null,
    };
  }
  if (req.mode === 'suggest-only') {
    return {
      model: req.policyDefaultModel,
      reason: `suggest-only: the table would choose ${best.model} (${best.effort}); keeping the policy default`,
      suggestion: best,
    };
  }
  return {
    model: best.model,
    reason: `measured: ${best.model} (${best.effort}) has the highest lower bound on success`,
    suggestion: best,
  };
}
