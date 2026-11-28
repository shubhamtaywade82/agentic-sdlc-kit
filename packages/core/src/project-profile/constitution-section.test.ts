import { describe, expect, it } from 'vitest';
import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { parseProfileYaml, serializeProfileYaml } from './serializer.js';

const base: ProjectProfile = { schemaVersion: 1, name: 'p', stack: ['node-typescript'], commands: {} };

describe('constitution section in project.yml', () => {
  it.each([true, false])('round-trips required: %s', (required) => {
    const text = serializeProfileYaml({ ...base, constitution: { required } });
    const parsed = parseProfileYaml(text);
    expect(parsed.ok && parsed.value.constitution).toEqual({ required });
  });

  it('a profile without the section stays without it', () => {
    const parsed = parseProfileYaml(serializeProfileYaml(base));
    expect(parsed.ok && parsed.value.constitution).toBeUndefined();
  });

  it('rejects a non-boolean required (never a truthy string)', () => {
    const text = serializeProfileYaml(base) + 'constitution:\n  required: yes\n';
    expect(parseProfileYaml(text).ok).toBe(false);
  });

  it('rejects an unknown key under constitution', () => {
    const text = serializeProfileYaml(base) + 'constitution:\n  requird: true\n';
    expect(parseProfileYaml(text).ok).toBe(false);
  });

  it('requires an explicit required value', () => {
    const text = serializeProfileYaml(base) + 'constitution: {}\n';
    expect(parseProfileYaml(text).ok).toBe(false);
  });

  it('regression: verification.strength survives a profile with no commands', () => {
    const text = serializeProfileYaml({
      ...base,
      verification: {
        strength: { enabled: true, threshold: 60, budgetMs: 300000, scope: 'diff', gateMode: 'warn' },
      },
    });
    expect(text).toContain('verification:');
    const parsed = parseProfileYaml(text);
    expect(parsed.ok && parsed.value.verification?.strength?.threshold).toBe(60);
  });
});
