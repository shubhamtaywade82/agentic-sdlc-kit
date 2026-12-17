// packages/contracts/src/packs/lock.ts
//
// The project-local pack lock, `.ai-kit/packs.lock.json`. It pins the SHA-256 digest of each installed pack's
// tree (`.ai-kit/packs/<id>/`) as it was when the pack was installed. An id is also a directory name, so it is
// held to the manifest's kebab form: a traversal segment such as `../x` cannot pass this schema. Duplicate ids
// are refused, because one pin per pack is the only meaning a lock can have.

import { z } from 'zod';

export const PACK_LOCK_SCHEMA = 'packs-lock/1' as const;

const PackId = z
  .string()
  .max(64)
  .regex(/^[a-z][a-z0-9-]*$/, 'kebab-case pack id');

const Sha256Hex = z.string().regex(/^[a-f0-9]{64}$/, 'lowercase sha256 hex digest');

export const PackLockEntrySchema = z.strictObject({
  id: PackId,
  digest: Sha256Hex,
});

export const PackLockSchema = z
  .strictObject({
    schema: z.literal(PACK_LOCK_SCHEMA),
    schemaVersion: z.number().int().positive().default(1),
    packs: z.array(PackLockEntrySchema),
  })
  .superRefine((lock, ctx) => {
    const seen = new Set<string>();
    lock.packs.forEach((entry, index) => {
      if (seen.has(entry.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['packs', index, 'id'],
          message: `pack "${entry.id}" is pinned more than once`,
        });
      }
      seen.add(entry.id);
    });
  });

export type PackLockEntry = z.infer<typeof PackLockEntrySchema>;
export type PackLock = z.infer<typeof PackLockSchema>;
