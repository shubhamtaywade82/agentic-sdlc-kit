// packages/core/src/workflows/evidence-binding.ts
//
// NEMESIS §9.4 — evidence must be tied to the change it judged.
//
// Every check is stamped with the commit it ran against and a canonical
// fingerprint of the task's planned relevant files. Finalize recomputes
// the fingerprint: a file changed after the check makes the old green
// run stale proof, not current proof. The fingerprint is content-based
// (not status-based) so committing the exact tested content does not
// invalidate evidence, while any edit does.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

const execFileAsync = promisify(execFile);

const DELETED = 'DELETED';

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

/**
 * Repo-relative POSIX path, or null when the plan names something that
 * escapes the repository (`/abs`, `../x`, a drive letter) — a path the
 * fingerprint cannot honestly cover.
 */
export function normalizeRepoPath(raw: string): string | null {
  const posix = raw.replaceAll('\\', '/').replace(/^\.\//, '');
  if (posix === '' || posix.startsWith('/') || /^[A-Za-z]:/.test(posix)) return null;
  const segments = posix.split('/').filter((s) => s !== '' && s !== '.');
  if (segments.length === 0 || segments.includes('..')) return null;
  return segments.join('/');
}

/**
 * Canonical fingerprint over `paths` (spec §9.4): each line is
 * `path:sha256(file_bytes)` (or `path:DELETED`), sorted lexicographically
 * and joined with `\n`; the result is `sha256:<hex>`.
 */
export async function diffFingerprint(
  projectRoot: string,
  paths: readonly string[],
): Promise<Result<string>> {
  const lines: string[] = [];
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
      lines.push(`${rel}:${createHash('sha256').update(bytes).digest('hex')}`);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        lines.push(`${rel}:${DELETED}`);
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
  lines.sort();
  const digest = createHash('sha256').update(lines.join('\n'), 'utf8').digest('hex');
  return { ok: true, value: `sha256:${digest}` };
}
