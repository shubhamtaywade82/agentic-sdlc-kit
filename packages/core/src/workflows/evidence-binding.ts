// packages/core/src/workflows/evidence-binding.ts
//
// SPEC §9.4 — evidence must be tied to the change it judged.
//
// Every check is stamped with the commit it ran against and a canonical
// fingerprint of the task's planned relevant files. Finalize recomputes
// the fingerprint: a file changed after the check makes the old green
// run stale proof, not current proof. The fingerprint is content-based
// (not status-based) so committing the exact tested content does not
// invalidate evidence, while any edit does.
//
// ENF-03: the canonical serialization lives in contracts
// (`computeFingerprint`); this module owns only the file-reading half —
// hashing actual file bytes and pairing them with their repo-relative
// paths — and never re-implements the join/sort/digest steps.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  computeFingerprint,
  DELETED_MARKER,
  normalizeRepoPath,
  Errors,
  type Result,
} from '@agentic-sdlc-kit/contracts';

const execFileAsync = promisify(execFile);

/** No commit (unborn branch) or no repository: an honest marker, never a fake SHA. */
export async function resolveHeadSha(projectRoot: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: projectRoot });
    const sha = stdout.trim().toLowerCase();
    return /^[0-9a-f]{40}$/.test(sha) ? sha : 'UNBORN';
  } catch {
    try {
      await execFileAsync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: projectRoot });
      return 'UNBORN';
    } catch {
      return 'NO_GIT';
    }
  }
}

export { normalizeRepoPath };

/**
 * Canonical fingerprint over `paths` (spec §9.4): each present file
 * contributes `path:sha256(file_bytes)`, each gone file the DELETED
 * marker; the contracts serializer produces the final `sha256:<hex>`.
 */
export async function diffFingerprint(
  projectRoot: string,
  paths: readonly string[],
): Promise<Result<string>> {
  const normalized: string[] = [];
  const hashes: string[] = [];
  for (const raw of paths) {
    const rel = normalizeRepoPath(raw);
    if (rel === null) {
      return {
        ok: false,
        error: Errors.contractInvalid(
          `Relevant path '${raw}' is not repo-relative — the diff fingerprint cannot cover it`,
        ),
      };
    }
    try {
      const bytes = await fs.readFile(path.join(projectRoot, rel));
      normalized.push(rel);
      hashes.push(createHash('sha256').update(bytes).digest('hex'));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        normalized.push(rel);
        hashes.push(DELETED_MARKER);
        continue;
      }
      return {
        ok: false,
        error: Errors.verificationFailed(
          `Relevant path '${rel}' could not be fingerprinted: ${(err as Error).message}`,
        ),
      };
    }
  }
  return computeFingerprint(normalized, hashes);
}
