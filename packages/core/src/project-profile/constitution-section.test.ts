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

  it('round-trips a codeIntelligence section', () => {
    const codeIntelligence = {
      provider: 'rails-flow-explorer' as const,
      serverId: 'rfe',
      failOpen: false,
      requireFreshRevision: true,
    };
    const parsed = parseProfileYaml(serializeProfileYaml({ ...base, codeIntelligence }));
    expect(parsed.ok && parsed.value.codeIntelligence).toEqual(codeIntelligence);
  });

  it('fills codeIntelligence defaults and rejects unknown keys', () => {
    const minimal = serializeProfileYaml(base) + 'codeIntelligence:\n  provider: rails-flow-explorer\n';
    const parsed = parseProfileYaml(minimal);
    expect(parsed.ok && parsed.value.codeIntelligence).toEqual({
      provider: 'rails-flow-explorer',
      serverId: 'rails-flow-explorer',
      failOpen: true,
      requireFreshRevision: true,
    });
    const typo = serializeProfileYaml(base) + 'codeIntelligence:\n  provder: rails-flow-explorer\n';
    expect(parseProfileYaml(typo).ok).toBe(false);
  });

  it.each([true, false])('round-trips reuseDecisions required: %s', (required) => {
    const text = serializeProfileYaml({ ...base, reuseDecisions: { required } });
    const parsed = parseProfileYaml(text);
    expect(parsed.ok && parsed.value.reuseDecisions).toEqual({ required });
  });

  it('rejects an unknown key under reuseDecisions', () => {
    const text = serializeProfileYaml(base) + 'reuseDecisions:\n  requird: true\n';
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
