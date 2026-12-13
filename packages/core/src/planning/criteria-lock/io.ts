// packages/core/src/planning/criteria-lock/io.ts
//
// Reading and writing the lock file. Reads fail closed: a file that exists
// but is unreadable, unparseable or schema-invalid is an error, never an
// absent lock. Writes are atomic (tmp file + rename).

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { CriteriaLockSchema, Errors, type CriteriaLock, type Result } from '@agentic-sdlc-kit/contracts';
import { criteriaLockPath } from './paths.js';

/** Parses the lock text; a malformed or schema-invalid file is an error that names the file. */
function parseLockText(file: string, raw: string): Result<CriteriaLock> {
  let candidate: unknown;
  try {
    candidate = JSON.parse(raw);
  } catch (err) {
    return {
      ok: false,
      error: Errors.planInvalid(`Malformed criteria lock at ${file}: ${(err as Error).message}`),
    };
  }
  const parsed = CriteriaLockSchema.safeParse(candidate);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    return {
      ok: false,
      error: Errors.planInvalid(`Invalid criteria lock at ${file}: ${detail}`),
    };
  }
  return { ok: true, value: parsed.data };
}

/** Read the lock at a file; `null` when absent. Malformed files fail closed. */
export async function readLockFile(file: string): Promise<Result<CriteriaLock | null>> {
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, value: null };
    return {
      ok: false,
      error: Errors.planInvalid(`Failed to read criteria lock at ${file}: ${(err as Error).message}`),
    };
  }
  return parseLockText(file, raw);
}

export async function readCriteriaLock(
  projectRoot: string,
  featureId: string,
): Promise<Result<CriteriaLock | null>> {
  return readLockFile(criteriaLockPath(projectRoot, featureId));
}

/** Atomic write (tmp file + rename), like all kit state and plan artifacts. */
export async function writeCriteriaLock(
  projectRoot: string,
  lock: CriteriaLock,
): Promise<Result<true>> {
  const target = criteriaLockPath(projectRoot, lock.featureId);
  try {
    await fs.mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(lock, null, 2) + '\n', 'utf8');
    await fs.rename(tmp, target);
    return { ok: true, value: true };
  } catch (err) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Failed to write criteria lock at ${target}: ${(err as Error).message}`,
      ),
    };
  }
}
