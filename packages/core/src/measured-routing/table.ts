// packages/core/src/measured-routing/table.ts
//
// Empirical routing (roadmap Phase 7, issue #48). Pure: aggregates observed runs into a table and
// refines the static M12 policy's default with it. The rules, in order:
//   1. An explicitly requested model always wins. Measured evidence never overrides it.
//   2. A cell with fewer than `minSamples` observations never drives a choice. It is reported only.
//   3. A candidate must fit the cost ceiling. The winner has the highest lower bound on success.
//   4. `suggest-only` (the default) keeps the policy's default model and reports what the table
//      would choose. Only `measured` changes the model.
//   5. `measured` never moves off the policy default unless the default's evidence can be compared:
//      with no evidence for the default, the default is kept (see chooseMeasured).
//   6. With a cost ceiling and no model that has evidence within it, no model is named (model: null).
//      Without a ceiling, the policy default stands when there is no evidence at all.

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
  // The policy's default model: what routing keeps unless measured evidence clears the bar. Null when the
  // project configures none, and then no model is named (ADR-0054).
  readonly policyDefaultModel: string | null;
  readonly policyDefaultEffort?: 'low' | 'medium' | 'high' | null;
  readonly requestedModel?: string;
  readonly mode: RoutingMode;
  readonly minSamples?: number;
  readonly costCeilingUnits?: number;
}

/** Which rule decided: the request, a measured move, the policy default, or no model at all. */
export type RoutingPrecedence = 'explicit' | 'measured' | 'policy-default' | 'no-model';

export interface MeasuredRoutingChoice {
  // null when no model may be named: no policy default is configured, or a cost ceiling is set and no
  // model with evidence fits it.
  readonly model: string | null;
  // The effort of the named model: the cell's when measured moved the choice, the policy default's
  // otherwise. Null when no rule names one (an explicit model carries no effort of its own).
  readonly effort: string | null;
  readonly precedence: RoutingPrecedence;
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

/** No policy default is configured, so no model is named. The table's own choice is still reported. */
function noDefaultChoice(req: MeasuredRoutingRequest, best: Cell | undefined): MeasuredRoutingChoice {
  const minSamples = req.minSamples ?? DEFAULT_MIN_SAMPLES;
  const reason =
    best === undefined
      ? `no policy default is configured, and no cell has ${minSamples}+ observations`
      : `no policy default is configured, so no model is named; the table would choose ${best.model} (${best.effort})`;
  return { model: null, effort: null, precedence: 'no-model', reason, suggestion: best ?? null };
}

/** No cell has evidence. Without a budget the policy default stands; with one, nothing proves a fit. */
function noEvidence(req: MeasuredRoutingRequest, defaultModel: string): MeasuredRoutingChoice {
  const minSamples = req.minSamples ?? DEFAULT_MIN_SAMPLES;
  if (req.costCeilingUnits === undefined) {
    return {
      model: defaultModel,
      effort: req.policyDefaultEffort ?? null,
      precedence: 'policy-default',
      reason: `no cell has ${minSamples}+ observations; keeping the policy default`,
      suggestion: null,
    };
  }
  return {
    model: null,
    effort: null,
    precedence: 'no-model',
    reason: `no model has ${minSamples}+ observations within the cost ceiling of ${req.costCeilingUnits}; refusing to name a model`,
    suggestion: null,
  };
}

/** Suggest-only (rule 4): the policy default stands, and the table's choice is reported. */
function suggestOnly(req: MeasuredRoutingRequest, defaultModel: string, best: Cell): MeasuredRoutingChoice {
  return {
    model: defaultModel,
    effort: req.policyDefaultEffort ?? null,
    precedence: 'policy-default',
    reason: `suggest-only: the table would choose ${best.model} (${best.effort}); keeping the policy default`,
    suggestion: best,
  };
}

/** A measured move onto the best cell. */
function moved(best: Cell, reason: string): MeasuredRoutingChoice {
  return { model: best.model, effort: best.effort, precedence: 'measured', reason, suggestion: best };
}

/** An explicit request is returned unchanged, and no measured evidence applies to it. */
function explicitChoice(model: string): MeasuredRoutingChoice {
  return {
    model,
    effort: null,
    precedence: 'explicit',
    reason: 'the model was explicitly requested; measured routing does not override it',
    suggestion: null,
  };
}

/**
 * Measured mode (rule 5). The policy default keeps its place unless the table can compare against it:
 * - default has evidence within budget: the best cell has the highest lower bound, so it can never
 *   sit below the default's, and a cheaper model is chosen only when its interval is not worse;
 * - default has evidence that exceeds the budget: it cannot run, so the best model within budget is chosen;
 * - default has no evidence: nothing can be compared, so the default is kept.
 */
function chooseMeasured(
  cells: readonly Cell[],
  req: MeasuredRoutingRequest,
  eligible: readonly Cell[],
  best: Cell,
  defaultModel: string,
): MeasuredRoutingChoice {
  const minSamples = req.minSamples ?? DEFAULT_MIN_SAMPLES;
  if (eligible.some((c) => c.model === defaultModel)) {
    return moved(best, `measured: ${best.model} (${best.effort}) has the highest lower bound on success`);
  }
  const defaultOverBudget = cells.some(
    (c) => c.taskType === req.taskType && c.model === defaultModel && c.n >= minSamples,
  );
  if (defaultOverBudget) {
    return moved(
      best,
      `measured: the policy default ${defaultModel} exceeds the cost ceiling; ${best.model} (${best.effort}) is the best model within it`,
    );
  }
  return {
    model: defaultModel,
    effort: req.policyDefaultEffort ?? null,
    precedence: 'policy-default',
    reason: `measured: ${defaultModel} has no evidence to compare ${best.model} against; keeping the policy default`,
    suggestion: best,
  };
}

export function chooseModel(cells: readonly Cell[], req: MeasuredRoutingRequest): MeasuredRoutingChoice {
  if (req.requestedModel !== undefined) return explicitChoice(req.requestedModel);
  const eligible = eligibleCells(cells, req);
  const best = eligible[0];
  const defaultModel = req.policyDefaultModel;
  if (defaultModel === null) return noDefaultChoice(req, best);
  if (best === undefined) return noEvidence(req, defaultModel);
  if (req.mode === 'suggest-only') return suggestOnly(req, defaultModel, best);
  return chooseMeasured(cells, req, eligible, best, defaultModel);
}
