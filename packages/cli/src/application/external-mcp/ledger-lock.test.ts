// The ledger lock excludes other holders, reclaims a lock left by a dead holder, keeps the
// lock of a holder that still exists however long it has been held, and bounds its wait.
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ledgerLockPath,
  LedgerLockedError,
  processStartIdentity,
  withLedgerLock,
} from './ledger-lock.js';

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ledger-lock-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const lockDir = () => ledgerLockPath(root);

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

  it('reclaims a lock whose holder cannot be named, once it is older than the stale limit', async () => {
    await fs.mkdir(lockDir(), { recursive: true });
    const old = new Date(Date.now() - 60 * 60 * 1000);
    await fs.utimes(lockDir(), old, old);
    await expect(withLedgerLock(root, async () => 'ran', 100)).resolves.toBe('ran');
  });

  it('reclaims a lock whose holder process no longer exists, without waiting out the stale limit', async () => {
    // A process that has exited and been reaped: its id answers no liveness probe.
    const child = spawn(process.execPath, ['-e', 'process.exit(0)']);
    expect(child.pid).toBeGreaterThan(0);
    const pid = child.pid as number;
    await new Promise((resolve) => child.on('exit', resolve));
    await fs.mkdir(lockDir(), { recursive: true });
    await fs.writeFile(path.join(lockDir(), 'holder'), `${pid}\nthe-dead-holder\n`, 'utf8');
    await expect(withLedgerLock(root, async () => 'ran', 100)).resolves.toBe('ran');
  });

  it('keeps the lock of a holder whose process still exists, however long it has been held', async () => {
    await fs.mkdir(lockDir(), { recursive: true });
    await fs.writeFile(path.join(lockDir(), 'holder'), `${process.pid}\nanother-holder\n`, 'utf8');
    const old = new Date(Date.now() - 60 * 60 * 1000);
    await fs.utimes(lockDir(), old, old);
    await expect(withLedgerLock(root, async () => 'never', 60)).rejects.toBeInstanceOf(
      LedgerLockedError,
    );
    // The live holder's claim is left exactly as it was: no taker overlapped it.
    await expect(fs.readFile(path.join(lockDir(), 'holder'), 'utf8')).resolves.toBe(
      `${process.pid}\nanother-holder\n`,
    );
  });

  it('does not remove a lock that was re-taken under the same name while this holder stalled', async () => {
    await withLedgerLock(
      root,
      async () => {
        // A reclaimer took the name after this holder stalled past every limit, and a new
        // holder wrote its own claim: this release must leave both alone.
        await fs.writeFile(path.join(lockDir(), 'holder'), '1\nthe-later-holder\n', 'utf8');
        await expect(fs.stat(lockDir())).resolves.toBeDefined();
        return 'ran';
      },
      100,
    );
    await expect(fs.readFile(path.join(lockDir(), 'holder'), 'utf8')).resolves.toBe(
      '1\nthe-later-holder\n',
    );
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

describe('start identity of a holder', () => {
  it('reclaims a lock whose recorded identity no longer matches the live process at its id', async () => {
    // The process id is alive, but the claim names a process that started at another time: the id was reused.
    expect(await processStartIdentity(process.pid)).toBeDefined();
    await fs.mkdir(lockDir(), { recursive: true });
    await fs.writeFile(
      path.join(lockDir(), 'holder'),
      `${process.pid}\nthe-reused-pid\nnot-this-process\n`,
      'utf8',
    );
    await expect(withLedgerLock(root, async () => 'ran', 100)).resolves.toBe('ran');
  });

  it('keeps a lock whose recorded identity matches the live holder, however long it has been held', async () => {
    const identity = await processStartIdentity(process.pid);
    expect(identity).toBeDefined();
    const claim = `${process.pid}\nanother-holder\n${identity}\n`;
    await fs.mkdir(lockDir(), { recursive: true });
    await fs.writeFile(path.join(lockDir(), 'holder'), claim, 'utf8');
    const old = new Date(Date.now() - 60 * 60 * 1000);
    await fs.utimes(lockDir(), old, old);
    await expect(withLedgerLock(root, async () => 'never', 60)).rejects.toBeInstanceOf(
      LedgerLockedError,
    );
    await expect(fs.readFile(path.join(lockDir(), 'holder'), 'utf8')).resolves.toBe(claim);
  });

  it('judges a claim with no recorded identity by its process id alone', async () => {
    await fs.mkdir(lockDir(), { recursive: true });
    await fs.writeFile(
      path.join(lockDir(), 'holder'),
      `${process.pid}\nanother-holder\n\n`,
      'utf8',
    );
    await expect(withLedgerLock(root, async () => 'never', 60)).rejects.toBeInstanceOf(
      LedgerLockedError,
    );
  });

  it('reads a stable identity for a live process, and none for one that has exited', async () => {
    const first = await processStartIdentity(process.pid);
    expect(first).toBeDefined();
    expect(await processStartIdentity(process.pid)).toBe(first);
    const child = spawn(process.execPath, ['-e', 'process.exit(0)']);
    const pid = child.pid as number;
    await new Promise((resolve) => child.on('exit', resolve));
    expect(await processStartIdentity(pid)).toBeUndefined();
  });
});

describe('lock implementation', () => {
  it('delegates to the shared core directory lock instead of defining a second protocol', async () => {
    const source = await fs.readFile(new URL('./ledger-lock.ts', import.meta.url), 'utf8');
    expect(source).toContain('withDirectoryLock');
    expect(source).not.toContain('function acquire(');
    expect(source).not.toContain('function reclaim(');
    expect(source).not.toContain('function writeClaim(');
    expect(source).not.toContain('function readStartIdentity(');
  });
});
