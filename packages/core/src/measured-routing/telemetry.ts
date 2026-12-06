// packages/core/src/measured-routing/telemetry.ts
//
// Turns one bench run into a routing observation (issue #48). The runner reports its model, effort and
// usage on its own stdout, as a line `kit-routing-telemetry: {json}`. Three cases yield no observation,
// and none is ever guessed or zero-filled (ADR-0030: a missing measure is not zero):
//   - an infrastructure error: it says nothing about the model;
//   - a truncated stdout: the telemetry line may have been cut;
//   - absent or malformed telemetry: the usage is unknown.

import {
  MeasuredRoutingObservationSchema,
  ROUTING_OBSERVATION_SCHEMA_VERSION,
  ROUTING_TELEMETRY_PREFIX,
  RoutingTelemetrySchema,
  type BenchOutcome,
  type MeasuredRoutingObservation,
  type RoutingTelemetry,
} from '@agentic-sdlc-kit/contracts';

/** The last telemetry line of a runner's stdout, or null when there is none that validates. */
export function parseRoutingTelemetry(stdout: string): RoutingTelemetry | null {
  const lines = stdout.split('\n').filter((line) => line.startsWith(ROUTING_TELEMETRY_PREFIX));
  const last = lines[lines.length - 1];
  if (last === undefined) return null;
  let json: unknown;
  try {
    json = JSON.parse(last.trimEnd().slice(ROUTING_TELEMETRY_PREFIX.length));
  } catch {
    return null;
  }
  const parsed = RoutingTelemetrySchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export interface RunForRouting {
  readonly runId: string;
  readonly occurredAt: string;
  readonly outcome: BenchOutcome;
  readonly durationMs: number;
  readonly stdout: string;
  readonly truncated: boolean;
}

/** A success is a passed observation, an agent failure is a failed one, and anything else is none. */
export function observationFromRun(run: RunForRouting): MeasuredRoutingObservation | null {
  if (run.outcome === 'infra_error' || run.truncated) return null;
  const telemetry = parseRoutingTelemetry(run.stdout);
  if (telemetry === null) return null;
  const parsed = MeasuredRoutingObservationSchema.safeParse({
    schemaVersion: ROUTING_OBSERVATION_SCHEMA_VERSION,
    id: run.runId,
    occurredAt: run.occurredAt,
    ...telemetry,
    verdict: run.outcome === 'success' ? 'passed' : 'failed',
    latencyMs: run.durationMs,
  });
  return parsed.success ? parsed.data : null;
}
