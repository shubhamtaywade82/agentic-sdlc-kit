// packages/core/src/work/capability-discovery.test.ts

import { describe, expect, it } from 'vitest';
import { discoverCapabilities } from './capability-discovery.js';
import type { CapabilityDescriptor, WorkIntent } from '@agentic-sdlc-kit/contracts';

describe('discoverCapabilities', () => {
  const caps = [
    { schemaVersion: 1 as const, id: 'rails-perf', version: '1.0.0', kind: 'skill' as const, description: 'Rails performance', intent: { workKinds: ['optimize', 'architecture-review'], taskTypes: [] }, stack: { stacks: ['ruby-rails'], requires: [] }, io: { inputs: [], outputs: [] }, permissions: { filesystemRead: ['repository'], filesystemWrite: ['none'], processExecution: false, networkAccess: false }, trust: 'reviewed' as const, evidence: { required: [], limitations: [] }, available: true, provenance: { repository: 'rails-perf' } },
    { schemaVersion: 1 as const, id: 'kit-verify', version: '1.0.0', kind: 'command' as const, description: 'Verify', intent: { workKinds: ['feature', 'fix', 'optimize'], taskTypes: [] }, stack: { stacks: [], requires: [] }, io: { inputs: [], outputs: [] }, permissions: { filesystemRead: ['repository'], filesystemWrite: ['none'], processExecution: true, networkAccess: false }, trust: 'trusted' as const, evidence: { required: ['check'], limitations: [] }, available: true },
    { schemaVersion: 1 as const, id: 'secret-scanner', version: '1.0.0', kind: 'tool' as const, description: 'Scan secrets', intent: { workKinds: ['feature', 'fix', 'review'], taskTypes: [] }, stack: { stacks: [], requires: [] }, io: { inputs: [], outputs: [] }, permissions: { filesystemRead: ['repository'], filesystemWrite: ['none'], processExecution: true, networkAccess: false }, trust: 'trusted' as const, evidence: { required: [], limitations: [] }, available: false },
  ];

  const intent = {
    schemaVersion: 1 as const,
    primary: { kind: 'feature' as const, confidence: 0.9, signals: [] },
    secondary: [],
    confidence: 0.9,
    explanation: 'feature',
    riskCeiling: 'R2' as const,
  };

  it('selects relevant capabilities', () => {
    const result = discoverCapabilities({
      availableCapabilities: caps as unknown as CapabilityDescriptor[],
      stacks: ['ruby-rails'],
      intent: intent as unknown as WorkIntent,
    });

    expect(result.selected.length).toBeGreaterThan(0);
    expect(result.selected.map((c) => c.id)).toContain('rails-perf');
    expect(result.selected.map((c) => c.id)).toContain('kit-verify');
  });

  it('flags unavailable capabilities', () => {
    const result = discoverCapabilities({
      availableCapabilities: caps as unknown as CapabilityDescriptor[],
      stacks: ['ruby-rails'],
      intent: intent as unknown as WorkIntent,
    });

    expect(result.unavailable.map((c) => c.id)).toContain('secret-scanner');
    expect(result.limitations).toContain('secret-scanner is known but not available');
  });

  it('caps at maxCapabilities', () => {
    const result = discoverCapabilities({
      availableCapabilities: caps as unknown as CapabilityDescriptor[],
      stacks: ['ruby-rails'],
      intent: intent as unknown as WorkIntent,
      maxCapabilities: 1,
    });

    expect(result.selected.length + result.unavailable.length).toBe(1);
  });
});
