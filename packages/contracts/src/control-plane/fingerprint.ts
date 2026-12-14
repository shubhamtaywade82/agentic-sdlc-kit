// packages/contracts/src/control-plane/fingerprint.ts
//
// SPEC §9.4 — THE canonical diff fingerprint (single implementation).
//
// Deterministic, order-independent serialization over a task's relevant
// paths: each line is `path:sha256(file_bytes)` (or `path:DELETED` for a
// gone file), lines are sorted lexicographically and joined with `\n`,
// and the fingerprint is `sha256:<hex>` of the joined bytes.
//
// This is the only implementation in the ecosystem (ADR-0047): every
// consumer imports it from contracts; core keeps only the file-reading
// half of the algorithm.

import { createHash } from 'node:crypto';
import { Errors, type Result } from '../common/index.js';

export const DELETED_MARKER = 'DELETED' as const;

/**
 * Repo-relative POSIX path, or null when the plan names something the
 * fingerprint cannot honestly cover (`/abs`, `../x`, a drive letter).
 */
export function normalizeRepoPath(raw: string): string | null {
  const posix = raw.replaceAll('\\', '/').replace(/^\.\//, '');
  if (posix === '' || posix.startsWith('/') || /^[A-Za-z]:/.test(posix)) return null;
  const segments = posix.split('/').filter((s) => s !== '' && s !== '.');
  if (segments.length === 0 || segments.includes('..')) return null;
  return segments.join('/');
}

/**
 * SPEC §9.4: `paths[i]` pairs with `hashes[i]`; a hash equal to the
 * DELETED marker means the file is gone. Returns `sha256:<hex>`.
 */
export function computeFingerprint(
  paths: readonly string[],
  hashes: readonly string[],
): Result<string> {
  if (paths.length !== hashes.length) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `computeFingerprint: paths (${paths.length}) and hashes (${hashes.length}) must pair one-to-one`,
      ),
    };
  }
  const lines = paths.map((p, i) => `${p}:${hashes[i]}`).sort();
  return { ok: true, value: `sha256:${createHash('sha256').update(lines.join('\n'), 'utf8').digest('hex')}` };
}
