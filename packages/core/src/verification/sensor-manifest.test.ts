import { describe, expect, it } from 'vitest';
import { rollupReportStatus } from '@agentic-sdlc-kit/contracts';
import {
  classifySensorOutcome,
  parseSensorManifest,
  resolveSensorManifests,
  runSensor,
  sensorFailureReason,
  sensorOutcomeToCheckStatus,
  toScannerRunSummary,
  toSensorCheck,
  type SensorExecutionResult,
  type SensorManifest,
} from './sensor-manifest.js';

const manifest: SensorManifest = {
  schemaVersion: 1,
  id: 'unit-tests',
  kind: 'deterministic',
  command: ['pnpm', 'test'],
  defaultSeverity: 'blocking',
  description: 'Run unit tests',
  fireOn: 'gate',
  limitations: [],
};

function execution(overrides: Partial<SensorExecutionResult>): SensorExecutionResult {
  return {
    timedOut: false,
    elapsedMs: 10,
    timeoutMs: 1000,
    exitCode: 0,
    stdout: JSON.stringify({ pass: true }),
    ...overrides,
  };
}

describe('parseSensorManifest', () => {
  it('accepts a valid manifest', () => {
    const result = parseSensorManifest(manifest);
    expect(result.ok).toBe(true);
  });

  it('rejects an invalid manifest', () => {
    const result = parseSensorManifest({ ...manifest, command: [] });
    expect(result.ok).toBe(false);
  });
});

describe('resolveSensorManifests', () => {
  it('resolves known ids', () => {
    const result = resolveSensorManifests([manifest], ['unit-tests']);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toHaveLength(1);
  });

  it('fails on an unknown id', () => {
    const result = resolveSensorManifests([manifest], ['missing']);
    expect(result.ok).toBe(false);
  });

  it('fails on a duplicate manifest id', () => {
    const result = resolveSensorManifests([manifest, manifest], ['unit-tests']);
    expect(result.ok).toBe(false);
  });
});

describe('classifySensorOutcome', () => {
  it('returns passed for a verified pass', () => {
    expect(classifySensorOutcome(execution({}))).toBe('passed');
  });

  it('returns failed for pass:false', () => {
    expect(
      classifySensorOutcome(execution({ stdout: JSON.stringify({ pass: false }) })),
    ).toBe('failed');
  });

  it('returns could_not_run for bad JSON', () => {
    expect(classifySensorOutcome(execution({ stdout: 'not json' }))).toBe('could_not_run');
  });

  it('returns tool_unavailable for exit 127', () => {
    expect(classifySensorOutcome(execution({ exitCode: 127 }))).toBe('tool_unavailable');
  });

  it('returns budget_override for a timed-out run', () => {
    expect(
      classifySensorOutcome(
        execution({ timedOut: true, elapsedMs: 1000, timeoutMs: 1000 }),
      ),
    ).toBe('budget_override');
  });

  it('returns could_not_run for a spawn error', () => {
    expect(
      classifySensorOutcome(execution({ spawnError: 'ENOENT', exitCode: null })),
    ).toBe('could_not_run');
  });

  it('returns could_not_run for a non-zero exit', () => {
    expect(classifySensorOutcome(execution({ exitCode: 2 }))).toBe('could_not_run');
  });
});

describe('sensorOutcomeToCheckStatus', () => {
  it('never treats tool_unavailable as passed', () => {
    expect(sensorOutcomeToCheckStatus('tool_unavailable')).toBe('skipped');
  });

  it('maps could_not_run and budget_override to blocked', () => {
    expect(sensorOutcomeToCheckStatus('could_not_run')).toBe('blocked');
    expect(sensorOutcomeToCheckStatus('budget_override')).toBe('blocked');
  });
});

describe('toSensorCheck and toScannerRunSummary', () => {
  it('produces a blocking check and scanner summary', () => {
    const result = {
      sensorId: manifest.id,
      outcome: 'passed' as const,
      durationMs: 10,
      required: true,
    };
    const check = toSensorCheck(manifest, result);
    const summary = toScannerRunSummary(manifest, result);
    expect(check.status).toBe('passed');
    expect(check.required).toBe(true);
    expect(summary.status).toBe('passed');
    expect(summary.required).toBe(true);
  });
});

describe('runSensor', () => {
  it('returns a passed report check without throwing', async () => {
    const output = await runSensor(manifest, {
      async run() {
        return {
          timedOut: false,
          elapsedMs: 5,
          timeoutMs: 1000,
          exitCode: 0,
          stdout: JSON.stringify({ pass: true }),
        };
      },
    });

    expect(output.ok).toBe(true);
    if (!output.ok) return;
    expect(output.value.result.outcome).toBe('passed');
    expect(output.value.check.status).toBe('passed');
    expect(output.value.scannerSummary.status).toBe('passed');
  });

  it('does not mark tool_unavailable as passed', async () => {
    const output = await runSensor(manifest, {
      async run() {
        return {
          timedOut: false,
          elapsedMs: 5,
          timeoutMs: 1000,
          exitCode: 127,
          stdout: '',
        };
      },
    });

    expect(output.ok).toBe(true);
    if (!output.ok) return;
    expect(output.value.result.outcome).toBe('tool_unavailable');
    expect(output.value.check.status).toBe('skipped');
    expect(output.value.check.status).not.toBe('passed');
  });

  it('maps a skipped required sensor to a blocked report', () => {
    const check = toSensorCheck(manifest, {
      sensorId: manifest.id,
      outcome: 'tool_unavailable',
      durationMs: 5,
      required: true,
    });
    const status = rollupReportStatus([check]);
    expect(status).toBe('blocked');
  });
});

describe('sensorFailureReason', () => {
  it('returns bad-output for non-boolean pass', () => {
    expect(
      sensorFailureReason(
        execution({ stdout: JSON.stringify({ pass: 'yes' }) }),
        'could_not_run',
      ),
    ).toBe('bad-output');
  });
});
// Compatibility with the external rubycritic-live gate (shubhamtaywade82/rubycritic-live, kit-sensor.json).
// The manifest below is that file; the outputs are what `rubycritic-live-gate --sensor` prints and exits with.
describe('rubycritic-live-gate sensor compatibility', () => {
  const rubycriticManifest = {
    schemaVersion: 1,
    id: 'rubycritic-live-gate',
    kind: 'deterministic',
    command: ['rubycritic-live-gate', '--project', '.', '--sensor'],
    defaultSeverity: 'advisory',
    description: 'RubyCritic quality gate for a Rails project.',
    fireOn: 'gate',
    timeoutSeconds: 600,
    limitations: ['Needs ruby and the rubycritic gem on PATH.'],
  };

  it('accepts the published sensor manifest', () => {
    expect(parseSensorManifest(rubycriticManifest).ok).toBe(true);
  });

  it('reads a passing gate as passed and a failing gate as failed, both with exit 0', () => {
    const passed = execution({
      stdout: JSON.stringify({ pass: true, status: 'pass', score: 99.72 }),
    });
    const failed = execution({
      stdout: JSON.stringify({ pass: false, status: 'fail', score: 40 }),
    });
    expect(classifySensorOutcome(passed)).toBe('passed');
    expect(classifySensorOutcome(failed)).toBe('failed');
  });

  it('reads exit 2 (the gate could not run) as could_not_run and a missing command as tool_unavailable', () => {
    expect(classifySensorOutcome(execution({ exitCode: 2, stdout: '' }))).toBe('could_not_run');
    expect(classifySensorOutcome(execution({ exitCode: 127, stdout: '' }))).toBe(
      'tool_unavailable',
    );
  });

  it('would misread a failed gate as could_not_run if the tool exited 1, which is why --sensor exists', () => {
    const plainFailure = execution({ exitCode: 1, stdout: JSON.stringify({ pass: false }) });
    expect(classifySensorOutcome(plainFailure)).toBe('could_not_run');
  });
});
