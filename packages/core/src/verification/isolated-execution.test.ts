// packages/core/src/verification/isolated-execution.test.ts
//
// Roadmap Phase 8 (issue #49): how a verification run decides between host and
// container execution, and which container shapes are runnable at all. The
// fail-closed rule under test: a declared policy that cannot be enforced is
// refused, never silently weakened.
import { describe, expect, it } from 'vitest';
import type { ContainerIsolation, ExecutionProfile } from '@agentic-sdlc-kit/contracts';
import { decideExecution, type IsolationDecision } from '../execution/isolation-check.js';
import { planExecution } from './isolated-execution.js';

const DIGEST = 'b'.repeat(64);

function containerProfile(overrides: Partial<ContainerIsolation> = {}): ExecutionProfile {
  return {
    schemaVersion: 1,
    kind: 'container',
    requireIsolation: true,
    container: {
      runtime: 'docker',
      image: `registry.example/tools/node@sha256:${DIGEST}`,
      network: 'none',
      allowedHosts: [],
      cpus: 2,
      memoryMb: 2048,
      timeoutSeconds: 600,
      ...overrides,
    },
  };
}

describe('planExecution', () => {
  it('no isolation request runs on the host', () => {
    const plan = planExecution(undefined);
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.kind).toBe('host');
  });

  it('a host profile runs on the host', () => {
    const profile: ExecutionProfile = { schemaVersion: 1, kind: 'host', requireIsolation: false };
    const plan = planExecution({ profile, workspace: '/w', decision: decideExecution(profile, null) });
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.kind).toBe('host');
  });

  it('a required profile with an unreachable runtime is refused, never weakened', () => {
    const profile = containerProfile();
    const decision = decideExecution(profile, { reachable: false, detail: 'daemon down' });
    const plan = planExecution({ profile, workspace: '/w', decision });
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.reason).toContain('Refusing to run on the host');
  });

  it('advisory isolation with an unreachable runtime falls back to host, and says so', () => {
    const profile = containerProfile();
    const advisory: ExecutionProfile = { ...profile, requireIsolation: false };
    const decision = decideExecution(advisory, { reachable: false, detail: 'daemon down' });
    const plan = planExecution({ profile: advisory, workspace: '/w', decision });
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.kind).toBe('host');
      expect(plan.note).toBeDefined();
      expect(plan.note).toContain('advisory');
    }
  });

  it('a reachable runtime with network none plans container execution', () => {
    const profile = containerProfile();
    const decision = decideExecution(profile, { reachable: true, detail: 'daemon 24.0' });
    const plan = planExecution({ profile, workspace: '/w', decision });
    expect(plan.ok).toBe(true);
    if (plan.ok && plan.kind === 'container') {
      expect(plan.isolation.image).toContain(DIGEST);
      expect(plan.workspace).toBe('/w');
    } else throw new Error('expected a container plan');
  });

  it('network allowlist is refused until an enforcement driver exists: bridge is unrestricted egress', () => {
    // containerRunArgv maps allowlist to a plain bridge network, which allows
    // ALL outbound traffic. Running that while the profile says allowHosts
    // would be a silently weaker profile — refused instead.
    const profile = containerProfile({ network: 'allowlist', allowedHosts: ['registry.npmjs.org'] });
    const decision = decideExecution(profile, { reachable: true, detail: 'daemon 24.0' });
    const plan = planExecution({ profile, workspace: '/w', decision });
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.reason).toContain('allowlist');
      expect(plan.reason).toContain('Refusing');
    }
  });

  it('a decision mode the planner does not know is refused, never guessed', () => {
    // A mode outside 'host' | 'container' — a future contract value or a
    // foreign caller. The planner must fail closed rather than assume that
    // anything unknown means container (or host).
    const profile = containerProfile();
    const decision = { ok: true, mode: 'hypervisor', reason: 'unknown mode' } as unknown as IsolationDecision;
    const plan = planExecution({ profile, workspace: '/w', decision });
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.reason).toContain('unknown isolation decision mode');
      expect(plan.reason).toContain('hypervisor');
    }
  });
});
