// packages/cli/src/application/external-mcp/ledger-lock.ts
//
// A lock across processes for the approval spend check and the `started` append. It is a
// directory created with mkdir, which is atomic on one filesystem, so two kit processes on
// one checkout cannot both hold it. A holder that died leaves the directory behind, and a lock
// older than STALE_MS is reclaimed. Waiting is bounded: a caller that cannot get the lock
// refuses its call rather than run it without the check.

import { promises as fs } from 'node:fs';
import path from 'node:path';

export const LEDGER_LOCK_PATH = path.join('.ai-kit', 'state', 'external-mcp', 'spend.lock');
export const LEDGER_WAIT_MS = 5_000;
const POLL_MS = 25;
const STALE_MS = 30_000;

export class LedgerLockedError extends Error {
  constructor() {
    super('the approval ledger is locked by another call');
    this.name = 'LedgerLockedError';
  }
}

export async function withLedgerLock<T>(
  projectRoot: string,
  work: () => Promise<T>,
  waitMs: number,
): Promise<T> {
  const dir = path.join(projectRoot, LEDGER_LOCK_PATH);
  await fs.mkdir(path.dirname(dir), { recursive: true });
  await acquire(dir, waitMs);
  try {
    return await work();
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function acquire(dir: string, waitMs: number): Promise<void> {
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      await fs.mkdir(dir);
      return;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
    await reclaimIfStale(dir);
    if (Date.now() >= deadline) throw new LedgerLockedError();
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

async function reclaimIfStale(dir: string): Promise<void> {
  try {
    const info = await fs.stat(dir);
    if (Date.now() - info.mtimeMs > STALE_MS) await fs.rm(dir, { recursive: true, force: true });
  } catch {
    // The holder released the lock between the check and the stat. Retrying is the right outcome.
  }
}
