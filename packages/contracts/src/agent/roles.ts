// Role definitions + delegation contracts (SPEC §15.1, T3.1).
//
// The orchestrator coordinates state and delegation and MUST NOT write
// product code. Each role declares whether it may write, so a delegation
// contract can enforce the boundary at spawn time (T3.2).

import { z } from 'zod';

export const AgentRoleSchema = z.enum([
  'orchestrator',
  'repository_analyst',
  'architect',
  'implementer',
  'test_engineer',
  'security_reviewer',
  'code_reviewer',
  'release_engineer',
]);
export type AgentRole = z.infer<typeof AgentRoleSchema>;

export const RoleCapabilitySchema = z.object({
  role: AgentRoleSchema,
  // Whether the role may write product code. Only implementer/test_engineer
  // (and release_engineer for delivery) may; orchestrator never does.
  mayWrite: z.boolean(),
  // Capability tags the role is granted at spawn time.
  capabilities: z.array(z.string().min(1)).default([]),
});
export type RoleCapability = z.infer<typeof RoleCapabilitySchema>;

export const AGENT_ROLES: readonly AgentRole[] = [
  'orchestrator',
  'repository_analyst',
  'architect',
  'implementer',
  'test_engineer',
  'security_reviewer',
  'code_reviewer',
  'release_engineer',
];

export function roleMayWrite(role: AgentRole): boolean {
  return role === 'implementer' || role === 'test_engineer' || role === 'release_engineer';
}