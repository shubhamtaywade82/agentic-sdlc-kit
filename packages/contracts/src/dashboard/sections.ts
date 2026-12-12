// packages/contracts/src/dashboard/sections.ts
//
// Vocabulary shared by every dashboard section. A status is part of the
// data, not decoration: a consumer must tell a fully read section from a
// partly read or unreadable one without guessing.

import { z } from 'zod';

/** `ok`: fully read. `partial`: some records read, some skipped (reason says which). `unavailable`: not read at all. */
export const SectionStatusSchema = z.enum(['ok', 'partial', 'unavailable']);
export type SectionStatus = z.infer<typeof SectionStatusSchema>;

/** Journal actor kinds; the snapshot carries the kind only, never the actor's identity. */
export const JournalActorKindSchema = z.enum(['agent', 'human', 'kit']);
