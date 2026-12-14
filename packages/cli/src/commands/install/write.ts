// packages/cli/src/commands/install/write.ts
// Execute the planned file operations: write create and overwrite-approved files, skip the rest,
// and record an ownership entry for each file written.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { OwnershipEntry } from '@agentic-sdlc-kit/contracts';
import { VERSION } from '../../application/version.js';
import type { InstallOperation } from './plan.js';

export interface WriteOutcome {
  readonly writtenFiles: string[];
  readonly skippedFiles: string[];
  readonly ownershipEntries: OwnershipEntry[];
}

export async function writeOperations(
  targetRoot: string,
  operations: readonly InstallOperation[],
  now: string,
): Promise<WriteOutcome> {
  const writtenFiles: string[] = [];
  const skippedFiles: string[] = [];
  const ownershipEntries: OwnershipEntry[] = [];
  for (const op of operations) {
    if (op.kind === 'skip-existing') {
      skippedFiles.push(op.path);
      continue;
    }
    const targetPath = path.join(targetRoot, op.path);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, op.content, 'utf8');
    writtenFiles.push(op.path);
    // By this point, the file was written (create or overwrite-approved);
    // preserved is false because we did not skip it.
    ownershipEntries.push({
      packageId: 'agentic-sdlc-kit',
      packageVersion: VERSION,
      path: op.path,
      sha256: op.sha256,
      installedAt: now,
      preserved: false,
    });
  }
  return { writtenFiles, skippedFiles, ownershipEntries };
}
