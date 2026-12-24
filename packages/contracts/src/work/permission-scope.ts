// packages/contracts/src/work/permission-scope.ts
//
// Universal work orchestration — independent per-repository permissions (D5-POL-01).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const CredentialClassSchema = z.enum(['none', 'read', 'write', 'admin']);
export type CredentialClass = z.infer<typeof CredentialClassSchema>;

export const ComponentPermissionSchema = z.strictObject({
  /** Component id. */
  componentId: z.string().min(1),
  /** Repository id. */
  repositoryId: z.string().min(1),
  /** Allowed path scopes (repository-relative). */
  allowedPaths: z.array(z.string().min(1)).default([]),
  /** Credential class granted. */
  credentialClass: CredentialClassSchema,
  /** Whether approval is required for writes. */
  approvalRequired: z.boolean().default(true),
  /** Approval binding token (must be unique per component). */
  approvalBinding: z.string().min(1).optional(),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type ComponentPermission = z.infer<typeof ComponentPermissionSchema>;

export const PermissionSetSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Per-component permissions. */
  entries: z.array(ComponentPermissionSchema).default([]),
  /** Aggregate limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type PermissionSet = z.infer<typeof PermissionSetSchema>;

export const componentPermissionSchema = ComponentPermissionSchema;
export const permissionSetSchema = PermissionSetSchema;
export const credentialClassSchema = CredentialClassSchema;
