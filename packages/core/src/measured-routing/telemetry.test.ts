// Turning a bench run into a routing observation (issue #48): the rules that never invent usage.
import { describe, expect, it } from 'vitest';
import { ROUTING_TELEMETRY_PREFIX } from '@agentic-sdlc-kit/contracts';
import { observationFromRun, parseRoutingTelemetry, type RunForRouting } from './telemetry.js';

const TELEMETRY = {
  model: 'fixture-model',
  effort: 'low',
  taskType: 'fix',
  tokensIn: 120,
  tokensOut: 40,
  costUnits: 2.5,
};
const line = (value: unknown): string => `${ROUTING_TELEMETRY_PREFIX}${JSON.stringify(value)}\n`;

const run = (overrides: Partial<RunForRouting> = {}): RunForRouting => ({
  runId: 'fix-1-1700000000000',
  occurredAt: '2026-12-06T10:00:00.000Z',
  outcome: 'success',
  durationMs: 850,
  stdout: line(TELEMETRY),
  truncated: false,
  ...overrides,
});

describe('parseRoutingTelemetry', () => {
  it('reads the last valid telemetry line of the runner output', () => {
    expect(parseRoutingTelemetry(`noise\n${line({ ...TELEMETRY, model: 'first' })}${line(TELEMETRY)}`)?.model).toBe('fixture-model');
  });

  it('returns null when no telemetry line is present', () => {
    expect(parseRoutingTelemetry('just the agent output\n')).toBeNull();
  });

  it('returns null for malformed JSON on the telemetry line', () => {
    expect(parseRoutingTelemetry(`${ROUTING_TELEMETRY_PREFIX}{not json\n`)).toBeNull();
  });

  it('refuses free text in the telemetry: a prompt or reply field fails the strict schema', () => {
    expect(parseRoutingTelemetry(line({ ...TELEMETRY, reply: 'the model said hello' }))).toBeNull();
  });

  it('refuses a model identifier that is not an identifier', () => {
    expect(parseRoutingTelemetry(line({ ...TELEMETRY, model: 'a model with spaces' }))).toBeNull();
  });
});

describe('observationFromRun', () => {
  it('a success is a passed observation, with the reported usage and the run wall-clock as latency', () => {
    const obs = observationFromRun(run());
    expect(obs).toMatchObject({ verdict: 'passed', model: 'fixture-model', effort: 'low', taskType: 'fix', tokensIn: 120, latencyMs: 850 });
  });

  it('an agent failure is a failed observation', () => {
    expect(observationFromRun(run({ outcome: 'agent_failed' }))?.verdict).toBe('failed');
  });

  it('an infrastructure error is no observation: it says nothing about the model', () => {
    expect(observationFromRun(run({ outcome: 'infra_error' }))).toBeNull();
  });

  it('truncated output is no observation: the telemetry line may have been cut', () => {
    expect(observationFromRun(run({ truncated: true }))).toBeNull();
  });

  it('absent telemetry is no observation, never a zero-usage observation', () => {
    expect(observationFromRun(run({ stdout: 'agent wrote nothing\n' }))).toBeNull();
  });

  it('telemetry with missing usage is no observation', () => {
    const { tokensIn: _omitted, ...withoutTokens } = TELEMETRY;
    expect(observationFromRun(run({ stdout: line(withoutTokens) }))).toBeNull();
  });
});
