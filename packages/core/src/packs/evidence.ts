// packages/core/src/packs/evidence.ts
//
// Read-only evaluation of evidence rules against a repository. The repository is untrusted input, so
// the view answers only for paths that resolve inside the root once symlinks are followed, and it
// reads at most MAX_EVIDENCE_BYTES. Anything that cannot be answered counts as absent: a hostile or
// broken file can make a detection miss, but it cannot make evaluation throw or match outside the root.
//
// Nothing here names a technology. The module evaluates the four primitives and two combinators that
// the pack contract defines; what a technology looks like is declared by its pack.

import { constants, promises as fs } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';
import type { EvidenceRule } from '@agentic-sdlc-kit/contracts';

export const MAX_EVIDENCE_BYTES = 256 * 1024;

export interface RepoView {
  /** True when the path resolves, through any symlinks, to a file or directory inside the root. */
  exists(relPath: string): Promise<boolean>;
  /** The text of a regular file inside the root, at most MAX_EVIDENCE_BYTES long; otherwise undefined. */
  readText(relPath: string): Promise<string | undefined>;
}

/**
 * `realRoot` must already be a realpath. If it is not, a repository reached through a symlink would
 * match nothing, because its resolved paths would never start with the unresolved root.
 */
export function createRepoView(realRoot: string): RepoView {
  const contained = async (rel: string): Promise<string | undefined> => {
    try {
      const real = await fs.realpath(path.resolve(realRoot, rel));
      return real === realRoot || real.startsWith(realRoot + path.sep) ? real : undefined;
    } catch {
      return undefined;
    }
  };
  return {
    exists: async (rel) => (await contained(rel)) !== undefined,
    readText: async (rel) => {
      const abs = await contained(rel);
      return abs === undefined ? undefined : readBoundedText(abs);
    },
  };
}

/**
 * The text of a regular file of at most `limit` bytes, or undefined. The open refuses a symlink at the
 * final component, which closes the window between the realpath check and the open. The size check runs
 * on the open handle rather than on an earlier stat, so a file that grows after a check cannot pass it.
 */
export async function readBoundedText(
  abs: string,
  limit = MAX_EVIDENCE_BYTES,
): Promise<string | undefined> {
  let handle: FileHandle | undefined;
  try {
    handle = await fs.open(abs, constants.O_RDONLY | constants.O_NOFOLLOW);
    if (!(await handle.stat()).isFile()) return undefined;
    const buffer = Buffer.alloc(limit + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return bytesRead > limit ? undefined : buffer.subarray(0, bytesRead).toString('utf8');
  } catch {
    return undefined;
  } finally {
    await handle?.close();
  }
}

function matchesPattern(text: string, pattern: string): boolean {
  try {
    return new RegExp(pattern, 'm').test(text);
  } catch {
    return false;
  }
}

function hasDottedKey(json: string, dotted: string): boolean {
  let node: unknown;
  try {
    node = JSON.parse(json);
  } catch {
    return false;
  }
  for (const part of dotted.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return true;
}

/** Whether a rule holds for the repository. Combinators stop at the first decisive child. */
export async function holds(rule: EvidenceRule, repo: RepoView): Promise<boolean> {
  if ('exists' in rule) return repo.exists(rule.exists);
  if ('fileMatches' in rule) {
    const text = await repo.readText(rule.fileMatches.path);
    return text !== undefined && matchesPattern(text, rule.fileMatches.pattern);
  }
  if ('jsonHasKey' in rule) {
    const text = await repo.readText(rule.jsonHasKey.path);
    return text !== undefined && hasDottedKey(text, rule.jsonHasKey.key);
  }
  if ('allOf' in rule) return everyHolds(rule.allOf, repo);
  return someHolds(rule.anyOf, repo);
}

async function everyHolds(rules: readonly EvidenceRule[], repo: RepoView): Promise<boolean> {
  for (const rule of rules) if (!(await holds(rule, repo))) return false;
  return true;
}

async function someHolds(rules: readonly EvidenceRule[], repo: RepoView): Promise<boolean> {
  for (const rule of rules) if (await holds(rule, repo)) return true;
  return false;
}
