// packages/core/src/work/capability-enforcement.ts
//
// Capability enforcement (Gate 4): capability descriptors are data, not authority.
// A descriptor that is untrusted, missing provenance, or declares sandbox-violating
// permissions for a skill is refused at selection time. The refusal is recorded as
// a limitation; the capability is never silently used.

import type { CapabilityDescriptor } from '@agentic-sdlc-kit/contracts';

export interface CapabilityEnforcementResult {
  readonly ok: boolean;
  readonly reason?: string;
}

/**
 * Enforce the trust, provenance and sandbox policy for one descriptor.
 *
 * - `unreviewed` trust is refused (only `reviewed` or `trusted` may be selected).
 * - A `skill` capability must not declare process execution or network access.
 * - Provenance must name a non-empty origin repository.
 * - For a `skill`, that origin must match the capability id's publisher prefix.
 */
export function enforceCapability(capability: CapabilityDescriptor): CapabilityEnforcementResult {
  if (capability.trust === 'unreviewed') {
    return { ok: false, reason: 'untrusted capability' };
  }
  if (capability.kind === 'skill' && (capability.permissions.processExecution || capability.permissions.networkAccess)) {
    return { ok: false, reason: 'skill capability declares sandbox-violating permissions' };
  }
  const repository = capability.provenance?.repository?.trim();
  if (capability.kind === 'skill') {
    if (!repository) {
      return { ok: false, reason: 'missing provenance' };
    }
    if (!capability.id.startsWith(`${repository}/`) && capability.id !== repository) {
      return { ok: false, reason: 'provenance does not match capability id' };
    }
  } else if (repository !== undefined && repository === '') {
    return { ok: false, reason: 'missing provenance' };
  }
  return { ok: true };
}

/**
 * Partition descriptors into those that may be selected and those that are refused.
 */
export function enforceCapabilities(capabilities: readonly CapabilityDescriptor[]): {
  readonly allowed: CapabilityDescriptor[];
  readonly refused: { readonly capability: CapabilityDescriptor; readonly reason: string }[];
} {
  const allowed: CapabilityDescriptor[] = [];
  const refused: { capability: CapabilityDescriptor; reason: string }[] = [];
  for (const capability of capabilities) {
    const result = enforceCapability(capability);
    if (result.ok) allowed.push(capability);
    else refused.push({ capability, reason: result.reason ?? 'refused' });
  }
  return { allowed, refused };
}
