// packages/contracts/src/improvement/kit-feedback.ts
//
// Upstream kit feedback (ADR-0028, "kit" target). A record about a failure of the kit itself,
// drafted inside a user's installation and submitted upstream only by that user.
//
// INVARIANT: the record is an allowlist. Every field is kit-owned or an enumeration. The only text
// field, `errorText`, is scrubbed before it is stored and must match a character set that cannot
// hold a path, an email, a quoted string or an identifier with underscores. Nothing about the
// user's project, repository or identity can be represented.

import { z } from 'zod';

export const KIT_FEEDBACK_SCHEMA_VERSION = 1 as const;

// Generic Node error codes. They describe the failure class, never the user's project.
export const KIT_FEEDBACK_ERROR_CODES = [
  'ENOENT',
  'EACCES',
  'EPERM',
  'EEXIST',
  'ENOTDIR',
  'EISDIR',
  'ENOTEMPTY',
  'EMFILE',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'ERR_MODULE_NOT_FOUND',
  'ERR_INVALID_ARG_TYPE',
] as const;
export const KitFeedbackErrorCodeSchema = z.enum(KIT_FEEDBACK_ERROR_CODES);
export type KitFeedbackErrorCode = z.infer<typeof KitFeedbackErrorCodeSchema>;

export const KIT_FEEDBACK_TEXT_MAX = 240;
// No `/`, `\`, `@`, quotes, backticks or underscores: a surviving path, email, quoted name or
// snake_case identifier fails validation even if the scrubber missed it.
export const KIT_FEEDBACK_TEXT_PATTERN = /^[A-Za-z0-9 .,:;!?()<>-]*$/;

export const KitFeedbackSchema = z
  .object({
    schemaVersion: z.literal(KIT_FEEDBACK_SCHEMA_VERSION),
    // Derived from kit-level fields only, so two users with the same bug share a key and no key
    // identifies a user or an installation.
    key: z.string().regex(/^[0-9a-f]{16}$/),
    kitVersion: z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/),
    command: z.string().regex(/^[a-z][a-z-]{0,31}$/),
    failure: z.enum(['runtime-error', 'internal-error']),
    exitCode: z.number().int().min(0).max(255),
    errorCode: KitFeedbackErrorCodeSchema.optional(),
    errorText: z.string().max(KIT_FEEDBACK_TEXT_MAX).regex(KIT_FEEDBACK_TEXT_PATTERN).optional(),
    os: z.enum(['linux', 'darwin', 'win32', 'other']),
    nodeMajor: z.number().int().positive(),
    occurrences: z.number().int().positive(),
  })
  .strict();
export type KitFeedback = z.infer<typeof KitFeedbackSchema>;
