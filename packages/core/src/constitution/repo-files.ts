// packages/core/src/constitution/repo-files.ts
//
// Enumerates repository files for whole-repo rule evaluation. Generated and
// VCS directories are skipped. Symlinks are not followed, so an evaluation
// never reads outside the repository.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, err, ok, type Result } from '@agentic-sdlc-kit/contracts';

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.ai-kit']);

async function walk(root: string, relDir: string, out: string[]): Promise<void> {
  const entries = await fs.readdir(path.join(root, relDir), { withFileTypes: true });
  for (const entry of entries) {
    const rel = relDir === '' ? entry.name : `${relDir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) await walk(root, rel, out);
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
}

export async function listRepoFiles(projectRoot: string): Promise<Result<string[]>> {
  const out: string[] = [];
  try {
    await walk(projectRoot, '', out);
  } catch (cause) {
    return err(Errors.internal(`cannot enumerate repository files under ${projectRoot}`, {}, cause));
  }
  return ok(out.sort());
}
