// packages/core/src/work/success-metrics.ts
//
// Universal work orchestration — success metrics (ADR-0053 §12).
//
// Tracks and computes DORA metrics and platform effectiveness measures.

import type {
  PlatformMetrics,
  MetricObservation,
  DoraMetrics,
} from '@agentic-sdlc-kit/contracts';

export interface MetricsTracker {
  readonly observations: MetricObservation[];
}

/**
 * Create a new metrics tracker.
 */
export function createMetricsTracker(): MetricsTracker {
  return { observations: [] };
}

/**
 * Record a metric observation.
 */
export function recordObservation(
  tracker: MetricsTracker,
  metric: string,
  value: number,
  unit: string,
  context: Record<string, string> = {},
): MetricObservation {
  const obs: MetricObservation = {
    id: `obs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    metric,
    value,
    unit,
    observedAt: new Date().toISOString(),
    context,
  };
  tracker.observations.push(obs);
  return obs;
}

/**
 * Compute platform metrics from observations.
 */
export function computePlatformMetrics(
  observations: MetricObservation[],
): PlatformMetrics {
  const now = new Date().toISOString();

  const getMetric = (name: string): number | undefined => {
    const obs = observations.filter((o) => o.metric === name);
    if (obs.length === 0) return undefined;
    return obs.reduce((sum, o) => sum + o.value, 0) / obs.length;
  };

  const dora: DoraMetrics = {
    changeLeadTimeMs: getMetric('change_lead_time_ms'),
    deploymentFrequency: getMetric('deployment_frequency'),
    failedDeploymentRecoveryTimeMs: getMetric('failed_deployment_recovery_time_ms'),
    changeFailRate: getMetric('change_fail_rate'),
    deploymentReworkRate: getMetric('deployment_rework_rate'),
  };

  return {
    schemaVersion: 1,
    intentRoutingAccuracy: getMetric('intent_routing_accuracy') ?? 0,
    capabilityRoutingAccuracy: getMetric('capability_routing_accuracy') ?? 0,
    timeToFirstUsefulResultMs: getMetric('time_to_first_useful_result_ms') ?? 0,
    unnecessaryBlockingRate: getMetric('unnecessary_blocking_rate') ?? 0,
    verificationReliability: getMetric('verification_reliability') ?? 0,
    regressionEscapeRate: getMetric('regression_escape_rate') ?? 0,
    contextEfficiency: getMetric('context_efficiency') ?? 0,
    recoverySuccessRate: getMetric('recovery_success_rate') ?? 0,
    crossRepoCompletionRate: getMetric('cross_repo_completion_rate') ?? 0,
    developerAcceptanceRate: getMetric('developer_acceptance_rate') ?? 0,
    dora: Object.values(dora).some((v) => v !== undefined) ? dora : undefined,
    measuredAt: now,
  };
}

/**
 * Record a work completion observation.
 */
export function recordWorkCompletion(
  tracker: MetricsTracker,
  workKind: string,
  durationMs: number,
  success: boolean,
  repository?: string,
): void {
  recordObservation(tracker, 'work_completed', success ? 1 : 0, 'boolean', {
    workKind,
    repository: repository ?? 'unknown',
  });
  recordObservation(tracker, 'work_duration_ms', durationMs, 'ms', {
    workKind,
    repository: repository ?? 'unknown',
  });
}

/**
 * Record a routing observation.
 */
export function recordRoutingObservation(
  tracker: MetricsTracker,
  expectedKind: string,
  actualKind: string,
  repository?: string,
): void {
  const match = expectedKind === actualKind ? 1 : 0;
  recordObservation(tracker, 'intent_routing_accuracy', match, 'boolean', {
    expected: expectedKind,
    actual: actualKind,
    repository: repository ?? 'unknown',
  });
}
