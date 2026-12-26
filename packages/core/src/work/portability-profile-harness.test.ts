// D6-PORTABILITY-01: portability assessment harness.
// Validates host/runtime profiles against declared scenarios using assessPortability.

import { describe, expect, it } from 'vitest';

import { assessPortability } from './portability-profile.js';

describe('portability assessment harness', () => {
  it('Mods profile passes when all declared scenarios have tests', () => {
    const profile = {
      hostId: 'agentic-mods',
      adapter: 'claude-code',
      supportedScenarios: ['AE-01', 'AE-02', 'AE-06'],
      unsupportedOps: ['live-smoke'],
      limitations: [],
    };
    const r = assessPortability({ profile, passingScenarios: ['AE-01', 'AE-02', 'AE-06'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(true);
    expect(r.value.missingTests).toEqual([]);
  });

  it('Mods profile fails when a scenario lacks a test', () => {
    const profile = {
      hostId: 'agentic-mods',
      adapter: 'claude-code',
      supportedScenarios: ['AE-01', 'AE-02', 'AE-06'],
      unsupportedOps: [],
      limitations: [],
    };
    const r = assessPortability({ profile, passingScenarios: ['AE-01', 'AE-02'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.missingTests).toContain('AE-06');
  });

  it('AMK profile passes when memory-port conformance tests pass', () => {
    const profile = {
      hostId: 'agent-memory-kit',
      adapter: 'memory-port',
      supportedScenarios: ['memory-port-conformance', 'mem-018'],
      unsupportedOps: ['live-integration'],
      limitations: ['no release', 'trust boundary open'],
    };
    const r = assessPortability({ profile, passingScenarios: ['memory-port-conformance', 'mem-018'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(true);
  });

  it('does not declare support without passing tests', () => {
    const profile = {
      hostId: 'agentic-runtime',
      adapter: 'none',
      supportedScenarios: ['AE-01'],
      unsupportedOps: [],
      limitations: ['unaudited'],
    };
    const r = assessPortability({ profile, passingScenarios: [] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
  });
});
