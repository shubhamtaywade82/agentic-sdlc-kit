// The ledger lock excludes other holders, reclaims a lock left by a dead holder, and bounds its wait.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LEDGER_LOCK_PATH, LedgerLockedError, withLedgerLock } from './ledger-lock.js';

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ledger-lock-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const lockDir = () => path.join(root, LEDGER_LOCK_PATH);

describe('withLedgerLock', () => {
  it('runs the work while holding the lock, and releases it afterwards', async () => {
    const value = await withLedgerLock(
      root,
      async () => {
        await expect(fs.stat(lockDir())).resolves.toBeDefined();
        return 42;
      },
      100,
    );
    expect(value).toBe(42);
    await expect(fs.stat(lockDir())).rejects.toThrow();
  });

  it('refuses after the wait when another holder keeps the lock', async () => {
    await fs.mkdir(lockDir(), { recursive: true });
    await expect(withLedgerLock(root, async () => 'never', 60)).rejects.toBeInstanceOf(
      LedgerLockedError,
    );
    // The other holder's lock is left alone.
    await expect(fs.stat(lockDir())).resolves.toBeDefined();
  });

  it('reclaims a lock left by a holder that died, once it is older than the stale limit', async () => {
    await fs.mkdir(lockDir(), { recursive: true });
    const old = new Date(Date.now() - 60 * 60 * 1000);
    await fs.utimes(lockDir(), old, old);
    await expect(withLedgerLock(root, async () => 'ran', 100)).resolves.toBe('ran');
  });

  it('lets one holder at a time through, within one process', async () => {
    // Which holder goes first is not promised: callers race on mkdir. What is promised is that they never overlap.
    let active = 0;
    let peak = 0;
    const holder = (ms: number) =>
      withLedgerLock(
        root,
        async () => {
          active += 1;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, ms));
          active -= 1;
        },
        2000,
      );
    await Promise.all([holder(80), holder(10), holder(10)]);
    expect(peak).toBe(1);
  });
});
