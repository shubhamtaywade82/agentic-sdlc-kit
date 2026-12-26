import { describe, expect, it } from 'vitest';
import { SensorManifestSchema, SensorOutcomeSchema } from './sensor-manifest.js';

const validManifest = {
  schemaVersion: 1,
  id: 'unit-tests',
  kind: 'deterministic',
  command: ['pnpm', 'test'],
  defaultSeverity: 'blocking',
  description: 'Run unit tests',
  fireOn: 'gate',
  timeoutSeconds: 120,
  matches: '**/*.ts',
  limitations: ['fixture only'],
};

describe('SensorManifestSchema', () => {
  it('accepts a valid manifest', () => {
    expect(SensorManifestSchema.safeParse(validManifest).success).toBe(true);
  });

  it('defaults fireOn to write', () => {
    const { fireOn: _fireOn, ...rest } = validManifest;
    const parsed = SensorManifestSchema.safeParse(rest);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.fireOn).toBe('write');
  });

  it('rejects an unknown kind', () => {
    expect(SensorManifestSchema.safeParse({ ...validManifest, kind: 'llm' }).success).toBe(false);
  });

  it('rejects an unknown severity', () => {
    expect(
      SensorManifestSchema.safeParse({ ...validManifest, defaultSeverity: 'critical' }).success,
    ).toBe(false);
  });

  it('rejects an empty command', () => {
    expect(SensorManifestSchema.safeParse({ ...validManifest, command: [] }).success).toBe(false);
  });

  it('rejects unknown fields', () => {
    expect(SensorManifestSchema.safeParse({ ...validManifest, extra: true }).success).toBe(false);
  });
});

describe('SensorOutcomeSchema', () => {
  it('accepts every documented outcome', () => {
    for (const outcome of [
      'passed',
      'failed',
      'could_not_run',
      'budget_override',
      'tool_unavailable',
    ]) {
      expect(SensorOutcomeSchema.safeParse(outcome).success).toBe(true);
    }
  });
});