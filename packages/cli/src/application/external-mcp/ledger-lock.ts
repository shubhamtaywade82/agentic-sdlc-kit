// packages/cli/src/application/external-mcp/ledger-lock.ts
//
// The spend ledger uses core's ownership-aware directory lock so journal and
// approval writes preserve the same cross-process safety guarantees.

import {
  DirectoryLockTimeoutError,
  kitStateRoot,
  processStartIdentity,
  withDirectoryLock,
} from '@agentic-sdlc-kit/core';
import path from 'node:path';

/** Under the kit's state root, beside the execution log it guards. */
export function ledgerLockPath(projectRoot: string): string {
  return path.join(kitStateRoot(projectRoot), 'state', 'external-mcp', 'spend.lock');
}

export const LEDGER_WAIT_MS = 5_000;

export class LedgerLockedError extends Error {
  constructor() {
    super('the approval ledger is locked by another call');
    this.name = 'LedgerLockedError';
  }
}

export { processStartIdentity };

/** Run `work` while holding the spend ledger's shared directory lock. */
export async function withLedgerLock<T>(
  projectRoot: string,
  work: () => Promise<T>,
  waitMs: number,
): Promise<T> {
  try {
    return await withDirectoryLock(ledgerLockPath(projectRoot), work, { waitMs });
  } catch (err) {
    if (err instanceof DirectoryLockTimeoutError) throw new LedgerLockedError();
    throw err;
  }
}
