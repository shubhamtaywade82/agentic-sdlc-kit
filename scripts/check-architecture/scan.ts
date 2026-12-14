// scripts/check-architecture/scan.ts
// File discovery for the architecture gate.

import { promises as fs } from 'node:fs';
import path from 'node:path';

const isTsFile = (name: string): boolean => name.endsWith('.ts') || name.endsWith('.tsx');

/** Plugins use hooks/, policies/, and tests/ instead of src/. Scan whichever exists. */
const CANDIDATE_DIRS = ['src', 'hooks', 'policies', 'tests'];

export async function listTsFiles(
  dir: string,
  accept: (name: string) => boolean = isTsFile,
  skip: ReadonlySet<string> = new Set(['node_modules', 'dist']),
): Promise<string[]> {
  const out: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (skip.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...(await listTsFiles(full, accept, skip)));
    } else if (e.isFile() && accept(e.name)) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Every TypeScript file under a package's candidate directories. tests/ joins the scan (ARCH-03):
 * the sibling-import invariant must hold for test files too. A missing directory is skipped.
 */
export async function collectPackageFiles(pkgDir: string): Promise<string[]> {
  let files: string[] = [];
  for (const d of CANDIDATE_DIRS) {
    try {
      const list = await listTsFiles(path.join(pkgDir, d));
      if (list.length > 0) files = files.concat(list);
    } catch {
      // dir doesn't exist; skip
    }
  }
  return files;
}

/** Test-only files (PR3 exception): may import @agentic-sdlc-kit/testing. */
export function isTestFile(file: string): boolean {
  const base = path.basename(file);
  return base.endsWith('.test.ts') || /^test-[a-z0-9-]*\.ts$/.test(base);
}
