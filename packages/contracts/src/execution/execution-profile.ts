// packages/contracts/src/execution/execution-profile.ts
//
// Where verification and evidence commands run (roadmap Phase 8, issue #49). `host` is the existing
// behaviour. `container` is opt-in and must fail closed: a profile that requires isolation never
// runs on the host when the runtime is unavailable.
//
// Containers reduce risk. They are not a complete kernel or security sandbox, and nothing here
// claims otherwise.

import { z } from 'zod';

export const EXECUTION_PROFILE_SCHEMA_VERSION = 1 as const;

const imageRef = z
  .string()
  .regex(/^[a-z0-9][a-z0-9._/-]*(:[A-Za-z0-9._-]+)?@sha256:[a-f0-9]{64}$/, 'image must be pinned by digest (@sha256:...)');

export const ContainerIsolationSchema = z
  .object({
    runtime: z.enum(['docker', 'podman']),
    image: imageRef,
    // Deny by default. An allowlist entry is a hostname; no wildcards.
    network: z.enum(['none', 'allowlist']),
    allowedHosts: z.array(z.string().regex(/^[a-z0-9.-]+$/, 'exact hostname only')).max(20),
    cpus: z.number().positive().max(64),
    memoryMb: z.number().int().positive().max(131072),
    // Seconds before the container is killed. The kit never waits forever.
    timeoutSeconds: z.number().int().positive().max(3600),
  })
  .strict()
  .refine((c) => c.network === 'allowlist' || c.allowedHosts.length === 0, {
    message: 'allowedHosts is only meaningful with network: allowlist',
    path: ['allowedHosts'],
  });
export type ContainerIsolation = z.infer<typeof ContainerIsolationSchema>;

export const ExecutionProfileSchema = z.discriminatedUnion('kind', [
  z.object({
    schemaVersion: z.literal(EXECUTION_PROFILE_SCHEMA_VERSION),
    kind: z.literal('host'),
    requireIsolation: z.literal(false),
  }).strict(),
  z.object({
    schemaVersion: z.literal(EXECUTION_PROFILE_SCHEMA_VERSION),
    kind: z.literal('container'),
    requireIsolation: z.boolean(),
    container: ContainerIsolationSchema,
  }).strict(),
]);
export type ExecutionProfile = z.infer<typeof ExecutionProfileSchema>;
