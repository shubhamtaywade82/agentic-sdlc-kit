// packages/core/src/work/success-metrics.test.ts

import { describe, expect, it } from 'vitest';
import {
  createMetricsTracker,
  recordObservation,
  computePlatformMetrics,
  recordWorkCompletion,
  recordRoutingObservation,
} from './success-metrics.js';

describe('createMetricsTracker', () => {
  it('creates an empty tracker', () => {
    const tracker = createMetricsTracker();
    expect(tracker.observations).toEqual([]);
  });
});

describe('recordObservation', () => {
  it('records an observation', () => {
    const tracker = createMetricsTracker();
    const obs = recordObservation(tracker, 'test_metric', 42, 'count', { foo: 'bar' });
    expect(obs.metric).toBe('test_metric');
    expect(obs.value).toBe(42);
    expect(obs.unit).toBe('count');
    expect(tracker.observations).toHaveLength(1);
  });
});

describe('computePlatformMetrics', () => {
  it('computes metrics from observations', () => {
    const tracker = createMetricsTracker();
    recordObservation(tracker, 'intent_routing_accuracy', 1, 'boolean');
    recordObservation(tracker, 'intent_routing_accuracy', 0, 'boolean');

    const metrics = computePlatformMetrics(tracker.observations);
    expect(metrics.schemaVersion).toBe(1);
    expect(metrics.intentRoutingAccuracy).toBe(0.5);
    expect(metrics.measuredAt).toBeTruthy();
  });

  it('returns defaults when no observations', () => {
    const metrics = computePlatformMetrics([]);
    expect(metrics.intentRoutingAccuracy).toBe(0);
    expect(metrics.dora).toBeUndefined();
  });
});

describe('recordWorkCompletion', () => {
  it('records work completion observations', () => {
    const tracker = createMetricsTracker();
    recordWorkCompletion(tracker, 'feature', 1000, true, 'repo-a');
    expect(tracker.observations).toHaveLength(2);
    expect(tracker.observations[0].metric).toBe('work_completed');
    expect(tracker.observations[1].metric).toBe('work_duration_ms');
  });
});

describe('recordRoutingObservation', () => {
  it('records routing accuracy', () => {
    const tracker = createMetricsTracker();
    recordRoutingObservation(tracker, 'fix', 'fix', 'repo-a');
    expect(tracker.observations).toHaveLength(1);
    expect(tracker.observations[0].metric).toBe('intent_routing_accuracy');
    expect(tracker.observations[0].value).toBe(1);
  });

  it('records mismatch', () => {
    const tracker = createMetricsTracker();
    recordRoutingObservation(tracker, 'fix', 'feature', 'repo-a');
    expect(tracker.observations[0].value).toBe(0);
  });
});