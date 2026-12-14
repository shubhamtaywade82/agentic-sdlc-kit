// packages/cli/src/commands/install/plan.ts
// Plan: one operation per profile file, with its create / skip / overwrite decision.

import path from 'node:path';
import { fileExists, sha256 } from './util.js';

export interface InstallOperation {
  path: string;
  kind: 'create' | 'skip-existing' | 'overwrite-approved';
  content: string;
  sha256: string;
}

export async function planOperations(
  targetRoot: string,
  files: ReadonlyArray<{ path: string; content: string }>,
): Promise<InstallOperation[]> {
  const operations: InstallOperation[] = [];
  for (const file of files) {
    const targetPath = path.join(targetRoot, file.path);
    const exists = await fileExists(targetPath);
    let kind: InstallOperation['kind'] = 'create';
    if (exists) {
      // Idempotent: skip files that already exist unless they're .gitkeep
      // (which are safe to overwrite).
      kind = file.path.endsWith('.gitkeep') ? 'overwrite-approved' : 'skip-existing';
    }
    const hash = await sha256(file.content);
    operations.push({ path: file.path, kind, content: file.content, sha256: hash });
  }
  return operations;
}
