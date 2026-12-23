// packages/core/src/work/capability-enforcement.test.ts

import { describe, expect, it } from 'vitest';
import type { CapabilityDescriptor } from '@agentic-sdlc-kit/contracts';
import { enforceCapability, enforceCapabilities } from './capability-enforcement.js';

function descriptor(overrides: Partial<CapabilityDescriptor> = {}): CapabilityDescriptor {
  return {
    schemaVersion: 1,
    id: 'agentic-rails-pack/rails-authentication',
    version: '1.0.0',
    kind: 'skill',
    description: 'Ruby/Rails authentication',
    intent: { workKinds: ['feature', 'fix'], taskTypes: [] },
    stack: { stacks: ['ruby-rails'], requires: ['agentic-rails-pack'] },
    io: { inputs: ['repository'], outputs: ['explanation'] },
    permissions: { filesystemRead: ['repository'], filesystemWrite: ['none'], processExecution: false, networkAccess: false },
    trust: 'reviewed',
    evidence: { required: ['source-location'], limitations: [] },
    available: true,
    provenance: { repository: 'agentic-rails-pack' },
    ...overrides,
  };
}

describe('enforceCapability', () => {
  it('allows a reviewed skill with matching provenance and safe permissions', () => {
    expect(enforceCapability(descriptor()).ok).toBe(true);
  });

  it('refuses an unreviewed capability', () => {
    const result = enforceCapability(descriptor({ trust: 'unreviewed' }));
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('untrusted capability');
  });

  it('refuses a skill that declares process execution', () => {
    const result = enforceCapability(
      descriptor({ permissions: { filesystemRead: ['repository'], filesystemWrite: ['none'], processExecution: true, networkAccess: false } }),
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('skill capability declares sandbox-violating permissions');
  });

  it('refuses a skill that declares network access', () => {
    const result = enforceCapability(
      descriptor({ permissions: { filesystemRead: ['repository'], filesystemWrite: ['none'], processExecution: false, networkAccess: true } }),
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('skill capability declares sandbox-violating permissions');
  });

  it('refuses a capability with missing provenance', () => {
    const result = enforceCapability(descriptor({ provenance: undefined }));
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('missing provenance');
  });

  it('refuses a skill whose provenance does not match its id', () => {
    const result = enforceCapability(descriptor({ provenance: { repository: 'other-pack' } }));
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('provenance does not match capability id');
  });

  it('allows a non-skill capability with process execution (ecosystem tool)', () => {
    const result = enforceCapability(
      descriptor({
        id: 'ecosystem/ci-agent',
        kind: 'mcp-server',
        trust: 'reviewed',
        permissions: { filesystemRead: ['repository'], filesystemWrite: ['repository'], processExecution: true, networkAccess: true },
        provenance: { repository: 'ci-agent' },
      }),
    );
    expect(result.ok).toBe(true);
  });
});

describe('enforceCapabilities', () => {
  it('partitions allowed and refused capabilities', () => {
    const allowed = descriptor();
    const refused = descriptor({ id: 'agentic-rails-pack/rails-x', trust: 'unreviewed', provenance: { repository: 'agentic-rails-pack' } });
    const result = enforceCapabilities([allowed, refused]);

    expect(result.allowed).toHaveLength(1);
    expect(result.allowed[0]?.id).toBe('agentic-rails-pack/rails-authentication');
    expect(result.refused).toHaveLength(1);
    expect(result.refused[0]?.reason).toBe('untrusted capability');
  });
});
