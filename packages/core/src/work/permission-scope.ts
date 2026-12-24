// packages/core/src/work/permission-scope.ts
//
// Universal work orchestration — independent per-repository permissions (D5-POL-01).

import type { PermissionSet } from '@agentic-sdlc-kit/contracts';
import { permissionSetSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface PermissionIsolationResult {
  readonly ok: boolean;
  readonly violations: readonly string[];
}

/**
 * Check that permissions are isolated per component: no shared approval
 * binding, no cross-component path leakage, no privilege accumulation.
 */
export function checkPermissionIsolation(set: PermissionSet): PermissionIsolationResult {
  const violations: string[] = [];
  const bindings = new Map<string, string>();
  const pathsByComponent = new Map<string, Set<string>>();

  for (const entry of set.entries) {
    if (entry.approvalBinding) {
      const owner = bindings.get(entry.approvalBinding);
      if (owner && owner !== entry.componentId) {
        violations.push(`approval binding ${entry.approvalBinding} shared between ${owner} and ${entry.componentId}`);
      }
      bindings.set(entry.approvalBinding, entry.componentId);
    }
    pathsByComponent.set(entry.componentId, new Set(entry.allowedPaths));
  }

  // cross-component path leakage: a path granted to one component must not be
  // granted to another with a higher credential class without explicit scope.
  const allPaths = new Map<string, string[]>();
  for (const entry of set.entries) {
    for (const p of entry.allowedPaths) {
      const owners = allPaths.get(p) ?? [];
      owners.push(entry.componentId);
      allPaths.set(p, owners);
    }
  }
  for (const [p, owners] of allPaths) {
    if (owners.length > 1) {
      violations.push(`path ${p} granted to multiple components: ${owners.join(', ')}`);
    }
  }

  // privilege accumulation: admin credential in more than one component
  const admins = set.entries.filter((e) => e.credentialClass === 'admin').map((e) => e.componentId);
  if (admins.length > 1) {
    violations.push(`admin credential granted to multiple components: ${admins.join(', ')}`);
  }

  return { ok: violations.length === 0, violations };
}

/**
 * Bind an approval to a specific component and action, producing a unique token.
 * Replaying the same token for a different component/action is rejected by
 * checkPermissionIsolation (binding mismatch).
 */
export function bindApproval(componentId: string, action: string): string {
  return `approval:${componentId}:${action}`;
}

export function validatePermissionSet(set: PermissionSet): Result<PermissionSet> {
  const parsed = permissionSetSchema.safeParse(set);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`permission set invalid: ${parsed.error.message}`) };
  }
  const isolation = checkPermissionIsolation(parsed.data);
  if (!isolation.ok) {
    return { ok: false, error: Errors.contractInvalid(`permission isolation failed: ${isolation.violations.join('; ')}`) };
  }
  return { ok: true, value: parsed.data };
}
