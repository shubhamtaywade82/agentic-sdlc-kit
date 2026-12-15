import { AGENT_ROLES as CONTRACT_ROLES, AgentRoleSchema, roleMayWrite, type AgentRole } from '@agentic-sdlc-kit/contracts';

export const AGENT_ROLES = CONTRACT_ROLES;

export function isAgentRole(value: unknown): value is AgentRole {
  return AgentRoleSchema.safeParse(value).success;
}

export function orchestratorWrites(): boolean {
  return roleMayWrite('orchestrator');
}

export function roleCapabilities(role: AgentRole): readonly string[] {
  switch (role) {
    case 'orchestrator':
      return ['state', 'delegation'];
    case 'repository_analyst':
      return ['read', 'impact_analysis'];
    case 'architect':
      return ['design', 'adr'];
    case 'implementer':
      return ['write', 'test'];
    case 'test_engineer':
      return ['test', 'coverage'];
    case 'security_reviewer':
      return ['security_review'];
    case 'code_reviewer':
      return ['review'];
    case 'release_engineer':
      return ['release', 'delivery'];
    default:
      return [];
  }
}