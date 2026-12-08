// packages/cli/src/commands/attach-store.ts
//
// Filesystem operations for `kit attach local|global|detach`.
//
// Attach hides generated machinery only. Project-owned files under .ai-kit (project.yml, the constitution,
// configuration) and the specification and plan folders stay tracked, so Mode 1 can run from a commit.

import { createHash } from 'node:crypto';
import { promises as fs, type Stats } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Generated machinery that attach hides. `worktrees` holds the Mode 1 checkouts, and AK-3 needs git status to stay
 * clean after a run. `keys` holds the agent session key, which must never be committed.
 */
export const MANAGED_PATHS: readonly string[] = [
  '.ai-kit/state',
  '.ai-kit/runs',
  '.ai-kit/journal',
  '.ai-kit/worktrees',
  '.ai-kit/keys',
];

/**
 * Paths the attach command managed before the narrowing. A repository attached under the old layout still has
 * these links, so detach has to undo them.
 */
export const LEGACY_PATHS: readonly string[] = [
  '.ai-kit',
  '.claude',
  'docs/specifications',
  'docs/plans',
];

const ROOT_PREFIX = '.ai-kit/';
/** Machinery names under `.ai-kit`. A restored legacy `.ai-kit` link leaves these in the store. */
const MACHINERY_NAMES = new Set(
  MANAGED_PATHS.filter((rel) => rel.startsWith(ROOT_PREFIX)).map((rel) =>
    rel.slice(ROOT_PREFIX.length),
  ),
);

export class AttachError extends Error {}

export function storeDirFor(root: string, env: NodeJS.ProcessEnv = process.env): string {
  const base = env['KIT_ATTACH_HOME'] ?? path.join(os.homedir(), '.agentic-sdlc', 'projects');
  const hash = createHash('sha256').update(root).digest('hex').slice(0, 8);
  return path.join(base, `${path.basename(root)}-${hash}`);
}

export const storeBase = (storeDir: string): string => path.dirname(storeDir);

async function lstatOrNull(p: string): Promise<Stats | null> {
  try {
    return await fs.lstat(p);
  } catch {
    return null;
  }
}

/**
 * A `.ai-kit` symlink from the old layout cannot hold the managed subdirectories: they would land wherever it
 * points. Attach refuses until it is detached.
 */
export async function assertNoLegacyRoot(root: string): Promise<void> {
  if ((await lstatOrNull(path.join(root, '.ai-kit')))?.isSymbolicLink()) {
    throw new AttachError(
      "'.ai-kit' is a symlink from the previous attach layout; run 'kit attach detach' first",
    );
  }
}

export async function attachLocal(root: string): Promise<void> {
  for (const rel of MANAGED_PATHS) {
    const abs = path.join(root, rel);
    if ((await lstatOrNull(abs))?.isSymbolicLink()) {
      throw new AttachError(
        `'${rel}' is a symlink; run 'kit attach detach' before switching modes`,
      );
    }
    await fs.mkdir(abs, { recursive: true });
  }
}

async function linkOne(root: string, storeDir: string, rel: string, adopt: boolean): Promise<void> {
  const abs = path.join(root, rel);
  const target = path.join(storeDir, rel);
  await fs.mkdir(target, { recursive: true });
  await fs.mkdir(path.dirname(abs), { recursive: true });
  const st = await lstatOrNull(abs);
  if (st?.isSymbolicLink()) {
    if ((await fs.readlink(abs)) !== target) {
      throw new AttachError(`'${rel}' points elsewhere; refusing to touch it`);
    }
    return;
  }
  if (st) await migrateExisting(abs, target, rel, adopt);
  await fs.symlink(target, abs, 'dir');
}

async function migrateExisting(
  abs: string,
  target: string,
  rel: string,
  adopt: boolean,
): Promise<void> {
  const st = await fs.lstat(abs);
  if (!st.isDirectory()) throw new AttachError(`'${rel}' exists and is not a directory`);
  if ((await fs.readdir(abs)).length > 0) {
    if (!adopt) {
      throw new AttachError(
        `'${rel}' has content; re-run with --adopt to migrate it into the store`,
      );
    }
    await fs.cp(abs, target, { recursive: true });
  }
  await fs.rm(abs, { recursive: true, force: true });
}

export async function attachGlobal(root: string, storeDir: string, adopt: boolean): Promise<void> {
  // Preflight so a refusal on a later path cannot leave a half-attached repo.
  for (const rel of MANAGED_PATHS) await preflight(path.join(root, rel), rel, adopt);
  for (const rel of MANAGED_PATHS) await linkOne(root, storeDir, rel, adopt);
}

async function preflight(abs: string, rel: string, adopt: boolean): Promise<void> {
  const st = await lstatOrNull(abs);
  if (!st || st.isSymbolicLink()) return;
  if (!st.isDirectory()) throw new AttachError(`'${rel}' exists and is not a directory`);
  if (!adopt && (await fs.readdir(abs)).length > 0) {
    throw new AttachError(`'${rel}' has content; re-run with --adopt to migrate it into the store`);
  }
}

export interface DetachResult {
  readonly removed: string[];
  readonly restored: string[];
}

/**
 * Unlinks attach's symlinks that point into the store. A legacy link also gets its user-authored content back in
 * the repository. The old layout linked whole folders into the store, so unlinking alone would make specs and
 * plans vanish from view. Machinery under a legacy `.ai-kit` stays in the store for the next `attach global`.
 */
export async function detachLinks(root: string, base: string): Promise<DetachResult> {
  const removed: string[] = [];
  const restored: string[] = [];
  for (const rel of [...MANAGED_PATHS, ...LEGACY_PATHS]) {
    const abs = path.join(root, rel);
    if (!(await lstatOrNull(abs))?.isSymbolicLink()) continue;
    const dest = await fs.readlink(abs);
    if (!dest.startsWith(base + path.sep)) continue; // not ours
    await fs.unlink(abs);
    removed.push(rel);
    if (LEGACY_PATHS.includes(rel)) restored.push(...(await restoreContent(root, rel, dest)));
  }
  return { removed, restored };
}

/** Copies a legacy link's content back, minus machinery. The link is already gone, so nothing is overwritten. */
async function restoreContent(root: string, rel: string, source: string): Promise<string[]> {
  const names = (await fs.readdir(source)).filter(
    (name) => !(rel === '.ai-kit' && MACHINERY_NAMES.has(name)),
  );
  if (names.length === 0) return [];
  await fs.mkdir(path.join(root, rel), { recursive: true });
  const restored: string[] = [];
  for (const name of names) {
    const dest = path.join(root, rel, name);
    await fs.cp(path.join(source, name), dest, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
    restored.push(path.join(rel, name));
  }
  return restored;
}

export async function describePath(root: string, rel: string): Promise<string> {
  const abs = path.join(root, rel);
  const st = await lstatOrNull(abs);
  if (!st) return `${rel} (absent)`;
  if (st.isSymbolicLink()) return `${rel} -> ${await fs.readlink(abs)} (global)`;
  return `${rel} (local dir)`;
}
