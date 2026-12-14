import { describe, expect, it } from 'vitest';
import { AGENT_ROLES, isAgentRole, orchestratorWrites, roleCapabilities } from './roles.js';
import { AgentRoleSchema, roleMayWrite } from '@agentic-sdlc-kit/contracts';

describe('agents.roles (T3.1)', () => {
  it('defines all 8 roles from SPEC §15.1', () => {
    expect(AGENT_ROLES.length).toBe(8);
    expect(AGENT_ROLES).toContain('orchestrator');
    expect(AGENT_ROLES).toContain('implementer');
  });

  it('orchestrator never writes product code', () => {
    expect(orchestratorWrites()).toBe(false);
    expect(roleMayWrite('orchestrator')).toBe(false);
  });

  it('implementer may write', () => {
    expect(roleMayWrite('implementer')).toBe(true);
  });

  it('validates role via schema', () => {
    expect(isAgentRole('orchestrator')).toBe(true);
    expect(isAgentRole('nope')).toBe(false);
    expect(AgentRoleSchema.safeParse('orchestrator').success).toBe(true);
  });

  it('role capabilities non-empty', () => {
    for (const role of AGENT_ROLES) {
      expect(roleCapabilities(role).length).toBeGreaterThan(0);
    }
  });
});