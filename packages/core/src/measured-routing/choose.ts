// packages/core/src/measured-routing/choose.ts
//
// `kit routing choose` (issue #48, ADR-0054): one read-only routing decision for a task. It reads the
// recorded observations and the project's routing section, aggregates the cells, and asks chooseModel.
// The decision is parsed against RoutingChoiceSchema before it is returned, so a decision that breaks
// its contract fails here rather than downstream. Nothing is written.

import {
  ROUTING_CHOICE_SCHEMA_VERSION,
  RoutingChoiceSchema,
  RoutingModelSchema,
  type RoutingChoice,
  type RoutingSettingsSection,
} from '@agentic-sdlc-kit/contracts';
import { readRoutingObservations } from './store.js';
import {
  aggregateObservations,
  chooseModel,
  type Cell,
  type MeasuredRoutingChoice,
  type RoutingMode,
} from './table.js';

export interface RoutingChoiceRequest {
  readonly taskType: string;
  readonly requestedModel?: string;
  /** The project's `routing:` section, or undefined when the profile declares none. */
  readonly settings?: RoutingSettingsSection;
}

export type RoutingChoiceResult =
  | { readonly ok: true; readonly value: RoutingChoice }
  | { readonly ok: false; readonly error: string };

export async function chooseRouting(
  projectRoot: string,
  request: RoutingChoiceRequest,
): Promise<RoutingChoiceResult> {
  // An explicit model is returned unchanged, so it is checked here: a bad value is a refusal, not a throw.
  if (request.requestedModel !== undefined && !RoutingModelSchema.safeParse(request.requestedModel).success) {
    return { ok: false, error: `requested model "${request.requestedModel}" is not a model identifier` };
  }
  const read = await readRoutingObservations(projectRoot);
  if (!read.ok) return read;
  const settings = request.settings ?? {};
  const mode: RoutingMode = settings.mode ?? 'suggest-only';
  const choice = chooseModel(aggregateObservations(read.value), {
    taskType: request.taskType,
    policyDefaultModel: settings.defaultModel ?? null,
    policyDefaultEffort: settings.defaultEffort ?? null,
    requestedModel: request.requestedModel,
    mode,
    minSamples: settings.minSamples,
    costCeilingUnits: settings.costCeilingUnits,
  });
  return { ok: true, value: toContract(mode, choice) };
}

/** The decision in the contract's shape. A cell's counts and latency are not part of the decision. */
function toContract(mode: RoutingMode, choice: MeasuredRoutingChoice): RoutingChoice {
  const parsed = RoutingChoiceSchema.safeParse({
    schemaVersion: ROUTING_CHOICE_SCHEMA_VERSION,
    mode,
    model: choice.model,
    effort: choice.effort,
    precedence: choice.precedence,
    reason: choice.reason,
    suggestion: choice.suggestion === null ? null : suggestionOf(choice.suggestion),
  });
  if (!parsed.success) throw new Error(`routing decision breaks its contract: ${parsed.error.message}`);
  return parsed.data;
}

function suggestionOf(cell: Cell) {
  return {
    taskType: cell.taskType,
    model: cell.model,
    effort: cell.effort,
    n: cell.n,
    successRate: cell.successRate,
    interval95: cell.interval95,
    medianCostUnits: cell.medianCostUnits,
  };
}
